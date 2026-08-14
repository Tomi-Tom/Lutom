/**
 * Scénario de bout en bout, en réseau réel.
 *
 * Le script monte le vrai serveur, ouvre un port éphémère, et y branche deux
 * clients Socket.IO qui jouent une partie complète face à deux robots. Rien
 * n'est simulé : même montage HTTP, même canal, mêmes accusés de réception,
 * mêmes vues par joueur qu'en production.
 *
 * Les deux clients ne s'appuient que sur `game.legalMoves`, c'est-à-dire sur ce
 * que le serveur leur envoie. Si la partie va au bout dans ces conditions, la
 * vue par joueur suffit à jouer et le protocole tient debout.
 *
 * Usage : `npx tsx packages/server/src/smoke.ts`
 */

import type { AddressInfo } from 'node:net';

import { io, type Socket } from 'socket.io-client';

import { chooseMove } from '@lutom/engine';

import { createLutomServer, SOCKET_PATH } from './app.js';
import type {
  Ack,
  ClientToServerEvents,
  JoinResult,
  ServerToClientEvents,
  SyncPayload,
} from '@lutom/engine';

// Les robots réfléchissent pour le confort des joueurs ; en CI, ce confort est
// du temps mort. Posé avant tout appel, la valeur est lue à chaque décision.
process.env.LUTOM_BOT_DELAY_MS ??= '1';

/** Budget total du scénario. Largement au-dessus des parties observées. */
const BUDGET_MS = 120_000;

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

interface Player {
  name: string;
  socket: Client;
  last: SyncPayload | null;
  acting: boolean;
  actions: number;
}

function emit<E extends keyof ClientToServerEvents, T>(
  socket: Client,
  event: E,
  payload: Parameters<ClientToServerEvents[E]>[0],
): Promise<T> {
  return new Promise((resolve, reject) => {
    (socket.emit as (name: E, data: unknown, ack: (result: Ack<T>) => void) => void)(
      event,
      payload,
      (result) => (result.ok ? resolve(result.data) : reject(new Error(result.error))),
    );
  });
}

function connect(url: string): Promise<Client> {
  const socket: Client = io(url, {
    path: SOCKET_PATH,
    addTrailingSlash: false,
    transports: ['websocket'],
  });
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

async function main(): Promise<void> {
  const server = createLutomServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const url = `http://127.0.0.1:${String(port)}`;
  console.log(`Serveur d'essai sur ${url}${SOCKET_PATH}`);

  const players: Player[] = [];
  let done: SyncPayload | null = null;
  // Passer par une fonction plutôt que par la variable : l'affectation a lieu
  // dans un écouteur, que l'analyse de flux de TypeScript ne voit pas.
  const finished = (): SyncPayload | null => done;

  /**
   * Joue dès que la main revient au client. Le pilotage est évènementiel : on
   * réagit au `sync`, jamais à une horloge, sinon le scénario mesurerait la
   * latence de son propre sondage plutôt que celle du serveur.
   */
  const pump = async (player: Player): Promise<void> => {
    if (player.acting) return;
    const game = player.last?.game;
    if (!game || game.status !== 'playing') return;
    if (game.current !== game.seat) return;

    player.acting = true;
    try {
      if (game.phase === 'await-roll') {
        await emit(player.socket, 'game:roll', {});
      } else {
        const move = chooseMove(game);
        if (!move) throw new Error(`${player.name} : aucun coup légal en phase await-move`);
        await emit(player.socket, 'game:move', { pawn: move.pawn });
      }
      player.actions += 1;
    } finally {
      player.acting = false;
    }
    // L'état a pu changer pendant l'aller-retour : on repasse.
    await pump(player);
  };

  for (const name of ['Tom', 'Zoé']) {
    const socket = await connect(url);
    const player: Player = { name, socket, last: null, acting: false, actions: 0 };
    socket.on('sync', (payload) => {
      player.last = payload;
      if (payload.game?.status === 'finished') done ??= payload;
      void pump(player).catch((error: Error) => {
        console.error(`${name} : ${error.message}`);
      });
    });
    socket.on('notice', (payload) => console.log(`  · ${name} : ${payload.message}`));
    players.push(player);
  }

  const host = players[0]!;
  const guest = players[1]!;
  const created = await emit<'room:create', JoinResult>(host.socket, 'room:create', {
    name: host.name,
    options: { sortieProtegee: true },
  });
  console.log(`Table ${created.code} créée`);
  await emit<'room:join', JoinResult>(guest.socket, 'room:join', {
    code: created.code,
    name: guest.name,
  });
  // Deux humains, deux robots : la table complète le tableau toute seule.
  await emit(host.socket, 'room:add-bot', { seat: 2 });
  await emit(host.socket, 'room:add-bot', { seat: 3 });
  await emit(host.socket, 'room:start', {});
  console.log('Partie lancée à 4 (2 joueurs, 2 robots)');

  const started = Date.now();
  while (!finished() && Date.now() - started < BUDGET_MS) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const close = (): void => {
    for (const player of players) player.socket.close();
    server.close();
  };

  const result = finished();
  if (!result) {
    close();
    throw new Error(
      `Partie non terminée après ${String(BUDGET_MS / 1000)} s ` +
        `(${String(players.map((player) => player.actions).reduce((a, b) => a + b, 0))} actions)`,
    );
  }

  const game = result.game!;
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `Partie terminée en ${elapsed} s — vainqueur : siège ${String(game.winner)}, ` +
      `ordre ${JSON.stringify(game.order)}`,
  );
  for (const player of players) {
    console.log(`  ${player.name} : ${String(player.actions)} actions envoyées`);
  }

  // Contrôles minimaux : un vainqueur, un classement complet, et une table qui
  // reste cohérente une fois la partie close.
  if (game.winner === null) throw new Error('Partie terminée sans vainqueur');
  if (game.order.length !== game.playerCount) throw new Error('Classement incomplet');
  if (result.room.status !== 'finished') throw new Error('La table n’est pas passée en terminée');
  if (result.serverNow <= 0) throw new Error('Horodatage serveur absent');

  // La revanche ramène la table au salon : le cycle complet est vérifié.
  await emit(host.socket, 'room:rematch', {});
  if (host.last?.room.status !== 'lobby') throw new Error('La revanche n’a pas rouvert le salon');
  console.log('Revanche : la table est revenue au salon');

  close();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
