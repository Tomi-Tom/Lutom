/**
 * La preuve du chantier : une connexion qui dépasse les cinq minutes.
 *
 * Tout le reste — le cadrage, la façade, le Durable Object — n'a été entrepris
 * que pour ça. Une fonction Vercel coupe la connexion à 300 s parce qu'elle vit
 * dans une invocation ; un Durable Object n'en a pas. Et une partie de petits
 * chevaux à quatre dépasse allègrement ces cinq minutes : c'est le format
 * normal du jeu, pas un cas limite.
 *
 * Le scénario est volontairement bête : on ouvre une table, on installe des
 * robots, on lance la partie, et on la **laisse courir** plus longtemps que le
 * plafond qu'on prétend avoir supprimé, en jouant au rythme du serveur. Si la
 * connexion avait été coupée puis rétablie en douce, le compteur de coupures le
 * dirait ; si la table avait disparu, l'action finale échouerait.
 *
 *     LUTOM_CHANNEL_URL=ws://127.0.0.1:8787/ws npx tsx src/smoke-endurance.ts
 *
 * Sans adresse, la sonde monte le serveur Node local : cela éprouve le canal
 * natif, mais pas le Durable Object. Pour la preuve complète, on vise
 * `wrangler dev` ou le Worker déployé.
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

/** Au-delà du plafond de 300 s qu'on teste, avec de la marge. */
const HOLD_MS = Number(process.env.LUTOM_HOLD_MS ?? 360_000);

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
    server = createLutomServer();
    await new Promise<void>((resolve) => server?.listen(0, resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') fail('port introuvable');
    url = `ws://127.0.0.1:${String(address.port)}${CHANNEL_PATH}`;
  }

  let drops = 0;
  let opens = 0;
  const channel = new Channel(() => adapt(url));
  channel.on('disconnect', () => {
    drops += 1;
    console.log(`  … coupure ${String(drops)} à ${new Date().toISOString()}`);
  });
  channel.on('connect', () => {
    opens += 1;
  });

  let last: SyncPayload | null = null;
  channel.on('sync', (payload: never) => {
    last = payload as SyncPayload;
  });
  // Lu à travers une fonction : le compilateur ne voit aucune écriture dans le
  // corps de la boucle et déduirait sinon que `last` vaut toujours `null`.
  const latest = (): SyncPayload | null => last;

  while (!channel.connected) await wait(50);
  const table = await channel.request<JoinResult>('room:create', {
    name: 'Sentinelle',
    options: {},
  });
  console.log(`Table ${table.code} ouverte sur ${url}`);

  // Une table à quatre, soit le format le plus long du jeu, et celui qui
  // dépassait le plafond.
  await channel.request('room:add-bot', { seat: 1 });
  await channel.request('room:add-bot', { seat: 2 });
  await channel.request('room:add-bot', { seat: 3 });
  await channel.request('room:start', {});
  console.log(`Partie à quatre lancée. On tient ${String(Math.round(HOLD_MS / 1000))} s…`);

  const start = Date.now();
  let rolls = 0;
  let moves = 0;
  let games = 1;
  let announced = 0;

  while (Date.now() - start < HOLD_MS) {
    const view = latest();
    if (view !== null) {
      const game = view.game;
      if (view.room.status === 'finished') {
        // Une partie de petits chevaux finit par se terminer : on enchaîne,
        // parce que c'est la connexion qu'on éprouve, pas la durée d'une manche.
        await channel.request('room:rematch', {}).catch(() => undefined);
        await channel.request('room:start', {}).catch(() => undefined);
        games += 1;
      } else if (game !== null && game.current === game.seat) {
        if (game.phase === 'await-roll') {
          await channel.request('game:roll', {}).catch(() => undefined);
          rolls += 1;
        } else {
          const move = game.legalMoves[0];
          if (move !== undefined) {
            await channel.request('game:move', { pawn: move.pawn }).catch(() => undefined);
            moves += 1;
          }
        }
      }
    }

    const held = Math.round((Date.now() - start) / 1000);
    if (held >= announced + 30) {
      announced = held - (held % 30);
      console.log(
        `  ${String(announced)} s — connecté : ${String(channel.connected)}` +
          ` — ${String(rolls)} lancers, ${String(moves)} coups, ${String(games)} parties`,
      );
    }
    await wait(200);
  }

  const elapsed = Math.round((Date.now() - start) / 1000);

  // La table est-elle toujours là, et le serveur répond-il encore ?
  const alive = await channel.request<JoinResult>('room:join', {
    code: table.code,
    name: 'Sentinelle',
    token: table.token,
  });
  if (alive.code !== table.code) fail('la table a changé de code sous nos pieds');
  await wait(300);
  const final = latest();
  if (final === null) fail('plus aucun état ne revient du serveur');
  if (final.room.players.length !== 4) {
    fail(`la table a perdu ses joueurs (${String(final.room.players.length)} au lieu de 4)`);
  }

  console.log('');
  console.log(`Tenu ${String(elapsed)} s en jouant sans interruption.`);
  console.log(`  lancers         : ${String(rolls)}`);
  console.log(`  coups           : ${String(moves)}`);
  console.log(`  parties menées  : ${String(games)}`);
  console.log(`  coupures subies : ${String(drops)}`);
  console.log(`  ouvertures      : ${String(opens)} (1 = jamais rouvert)`);
  console.log('  la table a répondu après l’attente : oui');

  if (elapsed < 300) fail('l’attente n’a pas dépassé le plafond qu’on teste');
  if (drops > 0) {
    console.log('');
    console.log('⚠ La connexion a été coupée puis rétablie : le plafond existe encore.');
    process.exit(1);
  }

  console.log('');
  console.log('Aucune coupure au-delà de cinq minutes. Le plafond a disparu.');
  channel.close();
  server?.close();
  process.exit(0);
}

main().catch((error: unknown) => {
  fail(error instanceof Error ? error.message : String(error));
});
