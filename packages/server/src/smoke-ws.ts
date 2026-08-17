/**
 * Scénario de bout en bout sur le canal natif.
 *
 * Il vérifie ce que les tests unitaires ne peuvent pas : qu'un vrai client
 * parle bien au serveur à travers le nouveau transport, accusés compris — y
 * compris les refus, et y compris les sièges de robots, qui sont la
 * particularité de Lutom : la table se compose siège par siège avant de partir.
 *
 * Sans adresse, il monte le serveur Node local ; avec, il éprouve un serveur
 * déjà debout — un Durable Object local ou déployé :
 *
 *     LUTOM_CHANNEL_URL=wss://… npx tsx packages/server/src/smoke-ws.ts
 */

import { WebSocket } from 'ws';

import {
  Channel,
  CHANNEL_PATH,
  type JoinResult,
  type SocketLike,
  type SyncPayload,
} from '@lutom/engine';

import { createLutomServer } from './app.js';

function fail(message: string): never {
  console.error(`ÉCHEC : ${message}`);
  process.exit(1);
}

function adapt(url: string): SocketLike {
  const socket = new WebSocket(url);
  const like: SocketLike = {
    send: (data) => socket.send(data),
    close: () => socket.close(),
    onopen: null,
    onclose: null,
    onmessage: null,
    onerror: null,
  };
  socket.onopen = () => like.onopen?.();
  socket.onclose = () => like.onclose?.();
  socket.onerror = () => like.onerror?.();
  socket.onmessage = (event: { data: unknown }) => {
    like.onmessage?.({ data: String(event.data) });
  };
  return like;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const external = process.env.LUTOM_CHANNEL_URL;
  let server: ReturnType<typeof createLutomServer> | null = null;
  let url: string;

  if (external !== undefined && external.length > 0) {
    url = external;
  } else {
    process.env.LUTOM_NATIVE_CHANNEL = '1';
    // Les robots réfléchissent vite : la sonde ne teste pas leur temporisation.
    process.env.LUTOM_BOT_DELAY_MS ??= '30';
    server = createLutomServer();
    await new Promise<void>((resolve) => server?.listen(0, resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') fail('port introuvable');
    url = `ws://127.0.0.1:${String(address.port)}${CHANNEL_PATH}`;
  }
  console.log(`Serveur visé : ${url}`);

  const channel = new Channel(() => adapt(url));
  let last: SyncPayload | null = null;
  const notices: string[] = [];
  channel.on('sync', (payload: never) => {
    last = payload as SyncPayload;
  });
  channel.on('notice', (payload: never) => {
    notices.push((payload as { message: string }).message);
  });

  while (!channel.connected) await wait(25);
  console.log('Canal ouvert');

  const table = await channel.request<JoinResult>('room:create', {
    name: 'Sentinelle',
    options: {},
  });
  console.log(`Table ${table.code} créée`);

  // Les sièges de robots sont propres à Lutom : on les installe un par un, et
  // le siège demandé doit être exactement celui qu'on obtient.
  await channel.request('room:add-bot', { seat: 1 });
  await channel.request('room:add-bot', { seat: 2 });
  await wait(100);
  const lobby = last as SyncPayload | null;
  if (!lobby) fail('aucun état reçu au salon');
  if (lobby.room.players.length !== 3) fail('la table devrait compter trois sièges');
  const seats = lobby.room.players.map((player) => `${String(player.seat)}${player.isBot ? 'R' : 'H'}`);
  console.log(`Sièges au salon : ${seats.join(' ')}`);
  if (!lobby.room.players.some((player) => player.seat === 1 && player.isBot)) {
    fail('le robot n’a pas pris le siège demandé');
  }

  // Un siège déjà pris doit être refusé, et le refus doit revenir au client.
  const occupe = await channel.request('room:add-bot', { seat: 1 }).then(
    () => null,
    (error: Error) => error.message,
  );
  if (occupe === null) fail('un siège occupé aurait dû être refusé');
  console.log(`Refus transmis : « ${occupe} »`);

  // Une option incompatible est refusée par le moteur, pas par le serveur
  // (R102, R138) : le canal doit rapporter ce refus-là aussi.
  const options = await channel.request('room:options', {
    options: { barrage: true, aucunSaut: true },
  }).then(
    () => null,
    (error: Error) => error.message,
  );
  if (options === null) fail('barrage + aucunSaut aurait dû être refusé');
  console.log(`Refus du moteur transmis : « ${options}. »`);

  await channel.request('room:start', {});
  await wait(150);
  const opening = last as SyncPayload | null;
  if (!opening?.game) fail('aucune partie reçue après le lancement');
  if (opening.room.status !== 'playing') fail('la table devrait être en partie');
  console.log(`Partie lancée à ${String(opening.room.players.length)} (1 joueur, 2 robots)`);

  // Le dé est tiré par le serveur (R25) : on le lance et on regarde ce qui
  // revient, sans jamais proposer de valeur.
  let rolls = 0;
  const start = Date.now();
  while (Date.now() - start < 20_000) {
    const view = last as SyncPayload | null;
    if (view?.game?.status === 'finished') break;
    if (view?.game && view.game.current === view.game.seat) {
      if (view.game.phase === 'await-roll') {
        await channel.request('game:roll', {}).catch(() => undefined);
        rolls += 1;
      } else {
        const move = view.game.legalMoves[0];
        if (move) await channel.request('game:move', { pawn: move.pawn }).catch(() => undefined);
      }
    }
    await wait(60);
  }
  if (rolls === 0) fail('le joueur n’a jamais eu la main en vingt secondes');
  console.log(`${String(rolls)} lancers joués à travers le canal`);

  const played = last as SyncPayload | null;
  if (!played?.game) fail('la partie a disparu en cours de route');
  const posé = played.game.pawns.flat().some((position) => position > 0);
  if (!posé) fail('aucun cheval n’a bougé : le moteur n’a rien reçu');
  console.log(`Avis reçus du serveur : ${String(notices.length)}`);

  channel.close();
  server?.close();
  console.log('Tout est vert.');
  process.exit(0);
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
