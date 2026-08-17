/**
 * Tests de la survie des tables à un redéploiement.
 *
 * L'audit avait relevé que les tables de Lutom ne vivaient que dans une `Map` :
 * un redéploiement en pleine partie à quatre les évaporait sans un mot pour les
 * joueurs. Le magasin répond à ça, mais un magasin qu'on n'éprouve pas est une
 * promesse, pas une garantie — d'où ce fichier.
 *
 * Le magasin d'essai **sérialise** ce qu'on lui confie, comme le ferait le
 * stockage d'un Durable Object. C'est volontaire : garder la référence vivante
 * masquerait exactement le défaut qu'on craint, une table « restaurée » qui ne
 * serait que l'objet en mémoire qu'on n'a jamais perdu.
 */

import { describe, expect, it } from 'vitest';

import type { SyncPayload } from '@lutom/engine';

import { RoomManager, type PersistedRoom, type RoomStore } from './rooms.js';

/** Magasin d'essai : une `Map`, mais qui recopie à l'entrée comme à la sortie. */
class FakeStore implements RoomStore {
  readonly rows = new Map<string, PersistedRoom>();
  readonly dropped: string[] = [];
  /** Combien de fois on a écrit : le point d'accroche unique doit suffire. */
  writes = 0;

  loadAll(): Promise<PersistedRoom[]> {
    return Promise.resolve([...this.rows.values()].map((row) => structuredClone(row)));
  }

  put(room: PersistedRoom): void {
    this.writes += 1;
    this.rows.set(room.code, structuredClone(room));
  }

  drop(code: string): void {
    this.rows.delete(code);
    this.dropped.push(code);
  }
}

/** Gestionnaire adossé à un magasin, avec le même émetteur factice qu'ailleurs. */
function withStore(store: RoomStore = new FakeStore()) {
  const last = new Map<string, SyncPayload>();
  const notices: { socketId: string; message: string }[] = [];
  const manager = new RoomManager(
    {
      toSocket: (socketId, payload) => last.set(socketId, payload),
      notice: (socketId, message) => notices.push({ socketId, message }),
    },
    {},
    store,
  );
  return { manager, last, notices, store };
}

/**
 * Le redéploiement : on éteint le gestionnaire, et on en rallume un neuf sur le
 * même magasin. Aucun état ne passe autrement que par le magasin — c'est tout
 * ce que le test cherche à garantir.
 */
async function redeploy(previous: RoomManager, store: FakeStore) {
  previous.stop();
  const next = withStore(store);
  const count = await next.manager.restore();
  return { ...next, count };
}

describe('écriture des tables', () => {
  it('écrit la table dès sa création', () => {
    const { manager, store } = withStore();
    const host = manager.createRoom('s0', 'Tom', {});
    expect((store as FakeStore).rows.get(host.code)).toBeDefined();
    expect((store as FakeStore).rows.get(host.code)!.players).toHaveLength(1);
    manager.stop();
  });

  it('réécrit la table à chaque mutation, sans qu’une action ait à y penser', () => {
    const { manager, store } = withStore();
    const fake = store as FakeStore;
    const host = manager.createRoom('s0', 'Tom', {});
    const afterCreate = fake.writes;

    manager.addBot('s0', 1);
    manager.addBot('s0', 2);

    expect(fake.writes).toBeGreaterThan(afterCreate);
    expect(fake.rows.get(host.code)!.players).toHaveLength(3);
    manager.stop();
  });

  it('efface du magasin une table qui n’a plus de raison d’exister', () => {
    const { manager, store } = withStore();
    const fake = store as FakeStore;
    const host = manager.createRoom('s0', 'Tom', {});
    // Seul au salon : partir dissout la table.
    manager.leave('s0');
    expect(fake.rows.has(host.code)).toBe(false);
    expect(fake.dropped).toContain(host.code);
    manager.stop();
  });

  it('sans magasin, une reprise ne trouve rien et ne se plaint pas', async () => {
    const manager = new RoomManager({ toSocket: () => undefined, notice: () => undefined });
    await expect(manager.restore()).resolves.toBe(0);
    manager.stop();
  });
});

describe('reprise après redéploiement', () => {
  it('retrouve les tables laissées par le processus précédent', async () => {
    const first = withStore();
    const store = first.store as FakeStore;
    const a = first.manager.createRoom('s0', 'Tom', {});
    const b = first.manager.createRoom('s1', 'Ana', {});

    const after = await redeploy(first.manager, store);

    expect(after.count).toBe(2);
    expect(after.manager.size()).toBe(2);
    // Les deux codes répondent encore : on peut y revenir.
    for (const table of [a, b]) {
      expect(() => after.manager.joinRoom('n0', table.code, 'Zoé')).not.toThrow();
      after.manager.leave('n0');
    }
    after.manager.stop();
  });

  it('garde le jeton de chaque siège, et donc l’identité du joueur', async () => {
    const first = withStore();
    const store = first.store as FakeStore;
    const host = first.manager.createRoom('s0', 'Tom', {});
    const joined = first.manager.joinRoom('s1', host.code, 'Ana');

    const after = await redeploy(first.manager, store);

    const back = after.manager.joinRoom('n1', host.code, 'Ana', joined.token);
    expect(back.playerId).toBe(joined.playerId);
    expect(back.token).toBe(joined.token);
    // Même siège qu'avant : la couleur ne change pas sous les pieds du joueur.
    const view = after.last.get('n1')!.room;
    const seat = view.players.find((player) => player.id === joined.playerId)!.seat;
    expect(seat).toBe(1);
    after.manager.stop();
  });

  it('conserve les sièges de robots installés par l’hôte', async () => {
    const first = withStore();
    const store = first.store as FakeStore;
    const host = first.manager.createRoom('s0', 'Tom', {});
    // Une table à quatre : un humain, trois robots — le format le plus courant
    // quand on joue seul, et celui qui a le plus à perdre à un redéploiement.
    first.manager.addBot('s0', 1);
    first.manager.addBot('s0', 2);
    first.manager.addBot('s0', 3);
    const names = (first.store as FakeStore).rows
      .get(host.code)!
      .players.filter((player) => player.isBot)
      .map((player) => player.name);

    const after = await redeploy(first.manager, store);

    const back = after.manager.joinRoom('n0', host.code, 'Tom', host.token);
    expect(back.playerId).toBe(host.playerId);
    const view = after.last.get('n0')!.room;
    const bots = view.players.filter((player) => player.isBot);
    // Robots en titre, à leurs places, toujours reconnus comme tels — et non
    // convertis en sièges humains vides, qui bloqueraient le départ.
    expect(bots.map((player) => player.seat).sort()).toEqual([1, 2, 3]);
    expect(bots.map((player) => player.name)).toEqual(names);
    // La table reste complète et prête à démarrer.
    expect(view.players).toHaveLength(4);
    after.manager.stop();
  });

  it('conserve les options de la table, qui décident des règles', async () => {
    const first = withStore();
    const store = first.store as FakeStore;
    const host = first.manager.createRoom('s0', 'Tom', {
      rebond: false,
      barrage: true,
      sortie1ou6: true,
    });

    const after = await redeploy(first.manager, store);
    after.manager.joinRoom('n0', host.code, 'Tom', host.token);

    const options = after.last.get('n0')!.room.options;
    expect(options.rebond).toBe(false);
    expect(options.barrage).toBe(true);
    expect(options.sortie1ou6).toBe(true);
    after.manager.stop();
  });

  it('n’écrase pas une table déjà ouverte dans le processus courant', async () => {
    const store = new FakeStore();
    const first = withStore(store);
    const host = first.manager.createRoom('s0', 'Tom', {});
    first.manager.stop();

    const second = withStore(store);
    // Une première reprise installe la table…
    await second.manager.restore();
    const before = second.manager.size();
    // …une seconde ne doit pas la dupliquer ni la remplacer par sa version disque.
    second.manager.joinRoom('n1', host.code, 'Ana');
    await second.manager.restore();

    expect(second.manager.size()).toBe(before);
    const view = second.last.get('n1')!.room;
    expect(view.players).toHaveLength(2);
    second.manager.stop();
  });
});

describe('une partie en cours survit au redéploiement', () => {
  it('reprend la partie où elle en était, positions et tour compris', async () => {
    const first = withStore();
    const store = first.store as FakeStore;
    const host = first.manager.createRoom('s0', 'Tom', {});
    first.manager.joinRoom('s1', host.code, 'Ana');
    first.manager.startGame('s0');
    // Quelques coups pour que l'état ait vraiment bougé.
    for (let turn = 0; turn < 6; turn += 1) {
      const view = first.last.get('s0')!;
      if (view.game === null || view.game.current !== view.game.seat) break;
      if (view.game.phase === 'await-roll') first.manager.roll('s0');
      else {
        const move = view.game.legalMoves[0];
        if (move === undefined) break;
        first.manager.move('s0', move.pawn);
      }
    }
    const saved = store.rows.get(host.code)!;
    expect(saved.status).toBe('playing');
    expect(saved.game).not.toBeNull();

    const after = await redeploy(first.manager, store);
    after.manager.joinRoom('n0', host.code, 'Tom', host.token);

    const resumed = after.last.get('n0')!;
    expect(resumed.room.status).toBe('playing');
    expect(resumed.game).not.toBeNull();
    // L'état de jeu est repris tel quel : mêmes quadrants, mêmes chevaux.
    expect(resumed.game!.pawns).toEqual(saved.game!.pawns);
    expect(resumed.game!.quadrants).toEqual(saved.game!.quadrants);
    expect(resumed.game!.current).toBe(saved.game!.current);
    after.manager.stop();
  });

  it('met les sièges humains en remplacement, pour que la table reparte à un seul retour (R72)', async () => {
    const first = withStore();
    const store = first.store as FakeStore;
    const host = first.manager.createRoom('s0', 'Tom', {});
    first.manager.joinRoom('s1', host.code, 'Ana');
    first.manager.joinRoom('s2', host.code, 'Zoé');
    first.manager.startGame('s0');

    const after = await redeploy(first.manager, store);
    after.manager.joinRoom('n0', host.code, 'Tom', host.token);

    const view = after.last.get('n0')!.room;
    // Celui qui est revenu tient sa place ; les deux absents sont remplacés le
    // temps qu'ils reviennent, donc la partie n'attend personne.
    const tom = view.players.find((player) => player.id === host.playerId)!;
    expect(tom.standIn).toBe(false);
    expect(tom.connected).toBe(true);
    const away = view.players.filter((player) => player.id !== host.playerId);
    expect(away).toHaveLength(2);
    for (const player of away) {
      expect(player.standIn).toBe(true);
      // Remplacé, pas dépossédé : le siège reste celui d'un humain.
      expect(player.isBot).toBe(false);
    }
    after.manager.stop();
  });
});
