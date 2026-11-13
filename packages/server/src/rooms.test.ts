/**
 * Tests d'intégration du gestionnaire de tables.
 *
 * Le `RoomManager` est piloté par un émetteur factice : aucun socket, aucun
 * réseau, mais exactement les mêmes appels que ceux d'`app.ts`. Ce qui est
 * vérifié ici, ce sont les décisions du serveur — composition de la table,
 * options, identité, minuteries — jamais les règles du jeu, qui ont leurs
 * propres tests dans le moteur.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { displayMs, type GameEvent } from '@lutom/engine';

import type { SyncPayload } from '@lutom/engine';
import { RoomError, RoomManager, STAND_IN_DELAY_MS, TURN_TIMEOUT_MS } from './rooms.js';

/** Émetteur d'essai : on garde le dernier `sync` et tout ce qui a été émis. */
function makeManager() {
  const last = new Map<string, SyncPayload>();
  const events: GameEvent[] = [];
  const notices: { socketId: string; message: string }[] = [];
  const manager = new RoomManager({
    toSocket: (socketId, payload) => {
      last.set(socketId, payload);
      if (payload.events.length > 0) events.push(...payload.events);
    },
    notice: (socketId, message) => notices.push({ socketId, message }),
  });
  return { manager, last, events, notices };
}

/** Table de `count` joueurs humains, assis et prêts à démarrer. */
function seated(count: number) {
  const context = makeManager();
  const host = context.manager.createRoom('s0', 'Tom', {});
  for (let index = 1; index < count; index += 1) {
    context.manager.joinRoom(`s${String(index)}`, host.code, `Joueur${String(index)}`);
  }
  return { ...context, host };
}

describe('composition de la table', () => {
  it('assoit l’hôte au siège 0 et lui donne un code à quatre lettres', () => {
    const { manager, last } = makeManager();
    const host = manager.createRoom('s0', 'Tom', {});
    expect(host.code).toMatch(/^[A-Z]{4}$/);
    const view = last.get('s0')!.room;
    expect(view.players).toHaveLength(1);
    expect(view.players[0]!.seat).toBe(0);
    expect(view.players[0]!.isHost).toBe(true);
    expect(view.minPlayers).toBe(2);
    expect(view.maxPlayers).toBe(4);
  });

  it('démarre à deux joueurs, sur des quadrants opposés', () => {
    const context = seated(2);
    context.manager.startGame('s0');
    const game = context.last.get('s0')!.game!;
    expect(context.last.get('s0')!.room.status).toBe('playing');
    expect(game.playerCount).toBe(2);
    // À deux, la géométrie sépare les couleurs : personne n'est collé à l'autre.
    expect(game.quadrants).toEqual([0, 2]);
  });

  it('démarre à trois joueurs', () => {
    const context = seated(3);
    context.manager.startGame('s0');
    const game = context.last.get('s2')!.game!;
    expect(game.playerCount).toBe(3);
    expect(game.quadrants).toEqual([0, 1, 2]);
    expect(game.seat).toBe(2);
  });

  it('démarre à quatre joueurs', () => {
    const context = seated(4);
    context.manager.startGame('s0');
    const game = context.last.get('s3')!.game!;
    expect(game.playerCount).toBe(4);
    expect(game.quadrants).toEqual([0, 1, 2, 3]);
    // Chaque joueur reçoit sa propre vue, jamais celle du voisin.
    expect(context.last.get('s1')!.game!.seat).toBe(1);
  });

  it('refuse de démarrer seul et refuse un cinquième joueur', () => {
    const context = seated(4);
    expect(() => context.manager.joinRoom('s4', context.host.code, 'Cinquième')).toThrow(
      /complète/,
    );
    const solo = makeManager();
    solo.manager.createRoom('a0', 'Tom', {});
    expect(() => solo.manager.startGame('a0')).toThrow(/au moins 2/);
  });

  it('réserve le lancement à l’hôte', () => {
    const context = seated(3);
    expect(() => context.manager.startGame('s1')).toThrow(/hôte/);
  });

  it('resserre les sièges quand un joueur quitte le salon', () => {
    const context = seated(4);
    context.manager.leave('s1');
    const seats = context.last.get('s0')!.room.players.map((player) => player.seat);
    // Les sièges sont l'ordre de jeu : un trou ferait sortir le moteur de son
    // domaine au moment de calculer les quadrants.
    expect(seats).toEqual([0, 1, 2]);
    context.manager.startGame('s0');
    expect(context.last.get('s0')!.game!.playerCount).toBe(3);
  });

  it('échange deux joueurs de place au lieu de laisser un trou', () => {
    const context = seated(3);
    context.manager.setSeat('s2', 0);
    const players = context.last.get('s0')!.room.players;
    expect(players.map((player) => player.seat)).toEqual([0, 1, 2]);
    expect(players.find((player) => player.name === 'Joueur2')!.seat).toBe(0);
    expect(players.find((player) => player.name === 'Tom')!.seat).toBe(2);
  });

  it('refuse un siège hors des quatre places', () => {
    const context = seated(2);
    expect(() => context.manager.setSeat('s0', 9 as never)).toThrow(/Siège invalide/);
    expect(() => context.manager.setSeat('s0', 'zéro' as never)).toThrow(/Siège invalide/);
  });
});

describe('variantes', () => {
  it('refuse la combinaison barrage + aucunSaut, même si le client est trafiqué', () => {
    const { manager } = makeManager();
    // Le serveur ne recopie pas la règle : il laisse le moteur refuser, et se
    // contente de traduire l'erreur pour le client.
    expect(() => manager.createRoom('s0', 'Tom', { barrage: true, aucunSaut: true })).toThrow(
      /incompatibles/,
    );
    const host = manager.createRoom('s0', 'Tom', { barrage: true });
    expect(() => manager.setOptions('s0', { barrage: true, aucunSaut: true })).toThrow(
      /incompatibles/,
    );
    // La table conserve les options valides précédentes.
    expect(host.code).toHaveLength(4);
  });

  it('refuse une valeur non booléenne et ignore une clé inconnue', () => {
    const { manager, last } = makeManager();
    expect(() => manager.createRoom('s0', 'Tom', { rebond: 'oui' })).toThrow(/booléen/);
    manager.createRoom('s0', 'Tom', { rebond: false, cheatMode: true });
    const options = last.get('s0')!.room.options;
    expect(options.rebond).toBe(false);
    expect(options).not.toHaveProperty('cheatMode');
  });

  it('réserve les variantes à l’hôte et les fige au démarrage', () => {
    const context = seated(2);
    expect(() => context.manager.setOptions('s1', { deuxChevaux: true })).toThrow(/hôte/);
    context.manager.setOptions('s0', { deuxChevaux: true });
    context.manager.startGame('s0');
    expect(context.last.get('s0')!.game!.pawnsPerPlayer).toBe(2);
    expect(() => context.manager.setOptions('s0', { deuxChevaux: false })).toThrow(/en cours/);
  });
});

describe('identité et reconnexion', () => {
  it('ne diffuse jamais le jeton de reconnexion aux autres joueurs', () => {
    const { manager, last } = makeManager();
    const host = manager.createRoom('s0', 'Tom', {});
    const guest = manager.joinRoom('s1', host.code, 'Zoé');

    const seenByGuest = JSON.stringify(last.get('s1'));
    expect(seenByGuest).not.toContain(host.token);
    expect(seenByGuest).toContain(host.playerId);
    expect(guest.token).not.toBe(guest.playerId);
  });

  it('ne laisse pas reprendre une place avec l’identifiant public d’autrui', () => {
    const { manager } = makeManager();
    const host = manager.createRoom('s0', 'Tom', {});
    // L'identifiant public est connu de toute la table : il ne doit pas suffire.
    const intrus = manager.joinRoom('s9', host.code, 'Intrus', host.playerId);
    expect(intrus.playerId).not.toBe(host.playerId);
  });

  it('retrouve siège et partie avec le jeton après une coupure', () => {
    const context = makeManager();
    const host = context.manager.createRoom('s0', 'Tom', {});
    const guest = context.manager.joinRoom('s1', host.code, 'Zoé');
    context.manager.joinRoom('s2', host.code, 'Max');
    context.manager.startGame('s0');
    const pawnsBefore = context.last.get('s1')!.game!.pawns;

    context.manager.disconnect('s1');
    const back = context.manager.joinRoom('s7', host.code, 'Zoé', guest.token);

    expect(back.playerId).toBe(guest.playerId);
    expect(context.last.get('s7')!.game!.seat).toBe(1);
    expect(context.last.get('s7')!.game!.pawns).toEqual(pawnsBefore);
    expect(context.last.get('s7')!.room.players).toHaveLength(3);
  });

  it('libère la place d’un joueur qui se déconnecte depuis le salon', () => {
    const { manager } = makeManager();
    const host = manager.createRoom('s0', 'Tom', {});
    const guest = manager.joinRoom('s1', host.code, 'Zoé');
    manager.disconnect('s1');
    // Le jeton ne sert plus à rien : la partie n'avait pas commencé.
    const back = manager.joinRoom('s1', host.code, 'Zoé', guest.token);
    expect(back.playerId).not.toBe(guest.playerId);
  });

  it('distingue deux joueurs qui choisissent le même pseudo', () => {
    const { manager, last } = makeManager();
    const host = manager.createRoom('s0', 'Tom', {});
    manager.joinRoom('s1', host.code, 'Tom');
    const names = last.get('s0')!.room.players.map((player) => player.name);
    expect(new Set(names).size).toBe(2);
  });
});

describe('actions de jeu', () => {
  it('refuse une action venue d’un joueur qui n’a pas la main', () => {
    const context = seated(2);
    context.manager.startGame('s0');
    const current = context.last.get('s0')!.game!.current;
    const idle = current === 0 ? 's1' : 's0';
    expect(() => context.manager.roll(idle)).toThrow(/de jouer/);
  });

  it('n’expose le dé qu’une fois lancé, et n’ouvre des coups qu’au joueur courant', () => {
    const context = seated(2);
    context.manager.startGame('s0');
    expect(context.last.get('s0')!.game!.die).toBeNull();

    const current = context.last.get('s0')!.game!.current;
    const socket = `s${String(current)}`;
    context.manager.roll(socket);
    const mine = context.last.get(socket)!.game!;
    const theirs = context.last.get(`s${String(1 - current)}`)!.game!;
    // Le dé est public une fois lancé ; les coups légaux, eux, n'appartiennent
    // qu'à celui qui a la main.
    if (mine.phase === 'await-move') {
      expect(mine.die).not.toBeNull();
      expect(mine.legalMoves.length).toBeGreaterThan(0);
      expect(theirs.legalMoves).toEqual([]);
    }
  });

  it('refuse un index de cheval fantaisiste avant même le moteur', () => {
    const context = seated(2);
    context.manager.startGame('s0');
    const socket = `s${String(context.last.get('s0')!.game!.current)}`;
    expect(() => context.manager.move(socket, 12 as never)).toThrow(/Cheval invalide/);
    expect(() => context.manager.move(socket, '0' as never)).toThrow(/Cheval invalide/);
  });

  it('joint l’horodatage serveur à chaque diffusion', () => {
    const context = seated(2);
    const before = Date.now();
    context.manager.startGame('s0');
    const payload = context.last.get('s0')!;
    // Le client compare les échéances à cette référence, pas à sa propre
    // horloge : une machine décalée affiche quand même le bon compte à rebours.
    expect(payload.serverNow).toBeGreaterThanOrEqual(before);
    expect(payload.room.turnDeadline).toBeGreaterThan(payload.serverNow);
    expect(payload.room.turnDurationMs).toBe(TURN_TIMEOUT_MS);
  });

  it('émet les évènements du moteur vers le client', () => {
    const context = seated(2);
    context.manager.startGame('s0');
    context.manager.roll(`s${String(context.last.get('s0')!.game!.current)}`);
    expect(context.events.some((event) => event.type === 'dice-rolled')).toBe(true);
  });
});

describe('minuteries', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('joue le coup d’office au bout du temps de réflexion', () => {
    vi.useFakeTimers();
    const context = seated(2);
    context.manager.startGame('s0');
    const before = context.last.get('s0')!.game!.current;

    vi.advanceTimersByTime(TURN_TIMEOUT_MS + 100);

    // Le dé est lancé pour lui (R94) : le tour n'est plus simplement perdu.
    expect(
      context.events.some((event) => event.type === 'dice-rolled' && event.seat === before),
    ).toBe(true);
    expect(context.events.some((event) => event.type === 'turn-passed' && event.reason === 'timeout')).toBe(false);
    expect(context.notices.some((entry) => /pas joué à temps/.test(entry.message))).toBe(true);
  });

  it('à l’échéance, sur deux coups possibles, joue celui du robot et fait rejouer un 6', () => {
    vi.useFakeTimers();
    const context = seated(2);
    context.manager.startGame('s0');
    const room = (context.manager as unknown as { rooms: Map<string, { game: unknown }> }).rooms.get(
      context.host.code,
    )!;
    const game = room.game as Record<string, unknown>;
    room.game = {
      ...game,
      current: 0,
      phase: 'await-move',
      die: 6,
      sixStreak: 1,
      options: { ...(game.options as object), victoireUnCheval: false },
      pawns: [[10, 30, -1, -1], [-1, -1, -1, -1]],
    };
    context.events.length = 0;

    vi.advanceTimersByTime(TURN_TIMEOUT_MS + 100);

    const kinds = context.events.map((event) => event.type);
    expect(kinds.some((kind) => kind === 'pawn-moved' || kind === 'pawn-out')).toBe(true);
    expect(kinds).toContain('extra-turn');
    expect(context.last.get('s0')!.game!.current).toBe(0);
  });

  it('ne réarme pas l’échéance quand un autre joueur se coupe et revient (constat 2)', () => {
    vi.useFakeTimers();
    const context = seated(2);
    const bob = context.manager.joinRoom('s2', context.host.code, 'Bob');
    context.manager.startGame('s0');
    const room = (context.manager as unknown as { rooms: Map<string, { game: { current: number } }> }).rooms.get(
      context.host.code,
    )!;
    // La main est à Tom (siège 0), qui ne joue plus.
    room.game = { ...room.game, current: 0 };
    (context.manager as unknown as { armTurn: (r: unknown) => void }).armTurn(room);
    const deadline = context.last.get('s0')!.room.turnDeadline;
    expect(deadline).not.toBeNull();

    // Bob perd le réseau et revient cinq fois en vingt-cinq secondes… mais
    // l'échéance est à vingt : le coup de Tom part avant.
    let socket = 's2';
    const seen: (number | null)[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      vi.advanceTimersByTime(2_000);
      context.manager.disconnect(socket);
      seen.push(context.last.get('s0')!.room.turnDeadline);
      vi.advanceTimersByTime(1_500);
      socket = `b${String(attempt)}`;
      context.manager.joinRoom(socket, context.host.code, 'Bob', bob.token);
      seen.push(context.last.get('s0')!.room.turnDeadline);
    }
    // 17,5 s écoulées : l'échéance n'a pas bougé d'une milliseconde.
    expect(seen.every((value) => value === deadline)).toBe(true);
    expect(context.notices.some((entry) => /pas joué à temps/.test(entry.message))).toBe(false);

    vi.advanceTimersByTime(3_000);
    expect(context.notices.some((entry) => /Tom n’a pas joué à temps/.test(entry.message))).toBe(true);
  });

  it('reprend l’échéance avec le temps qui restait quand la table se réveille', () => {
    vi.useFakeTimers();
    const context = seated(2);
    const guest = context.manager.joinRoom('s2', context.host.code, 'Max');
    context.manager.disconnect('s1');
    context.manager.startGame('s0');
    const deadline = context.last.get('s0')!.room.turnDeadline!;
    vi.advanceTimersByTime(12_000);
    context.manager.disconnect('s0');
    context.manager.disconnect('s2');
    vi.advanceTimersByTime(60_000);
    context.manager.joinRoom('s9', context.host.code, 'Max', guest.token);
    const resumed = context.last.get('s9')!.room.turnDeadline!;
    // 8 s restaient : elles reprennent, décalées de la minute de sommeil.
    expect(resumed - deadline).toBe(60_000);
  });

  it('laisse un délai de grâce avant de remplacer un joueur déconnecté', () => {
    vi.useFakeTimers();
    const context = seated(2);
    const guest = context.manager.joinRoom('s2', context.host.code, 'Max');
    context.manager.startGame('s0');
    context.manager.disconnect('s2');

    const pending = context.last.get('s0')!.room.players.find((p) => p.id === guest.playerId)!;
    expect(pending.standIn).toBe(false);
    expect(pending.connected).toBe(false);

    vi.advanceTimersByTime(STAND_IN_DELAY_MS + 100);
    const replaced = context.last.get('s0')!.room.players.find((p) => p.id === guest.playerId)!;
    expect(replaced.standIn).toBe(true);
    // La place reste celle du joueur : il n'est pas devenu un robot en titre.
    expect(replaced.isBot).toBe(false);
  });

  it('rend la main au joueur qui revient', () => {
    vi.useFakeTimers();
    const context = seated(2);
    const guest = context.manager.joinRoom('s2', context.host.code, 'Max');
    context.manager.startGame('s0');
    context.manager.disconnect('s2');
    vi.advanceTimersByTime(STAND_IN_DELAY_MS + 100);

    context.manager.joinRoom('s9', context.host.code, 'Max', guest.token);
    const back = context.last.get('s9')!.room.players.find((p) => p.id === guest.playerId)!;
    expect(back.standIn).toBe(false);
    expect(back.connected).toBe(true);
  });

  it('suspend le compte à rebours quand plus personne ne regarde', () => {
    vi.useFakeTimers();
    const context = seated(2);
    context.manager.startGame('s0');
    context.manager.disconnect('s0');
    context.manager.disconnect('s1');
    // Aucune diffusion ne peut plus atteindre personne : l'important est
    // qu'aucune minuterie ne tourne dans le vide.
    const eventsBefore = context.events.length;
    vi.advanceTimersByTime(5 * TURN_TIMEOUT_MS);
    expect(context.events.length).toBe(eventsBefore);
  });
});

describe('robots', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('complète la table avec des robots et démarre', () => {
    const { manager, last } = makeManager();
    manager.createRoom('s0', 'Tom', {});
    manager.addBot('s0', 1);
    manager.addBot('s0', 3);

    const players = last.get('s0')!.room.players;
    expect(players.filter((player) => player.isBot)).toHaveLength(2);
    // Les sièges se resserrent : le robot demandé en 3 s'assoit en 2.
    expect(players.map((player) => player.seat)).toEqual([0, 1, 2]);
    // Un robot ne doit jamais passer pour un joueur déconnecté.
    expect(players.every((player) => player.connected)).toBe(true);

    manager.startGame('s0');
    expect(last.get('s0')!.game!.playerCount).toBe(3);
  });

  it('réserve les robots à l’hôte et refuse une place occupée', () => {
    const { manager } = makeManager();
    const host = manager.createRoom('s0', 'Tom', {});
    manager.joinRoom('s1', host.code, 'Zoé');
    expect(() => manager.addBot('s1', 2)).toThrow(/hôte/);
    expect(() => manager.addBot('s0', 0)).toThrow(/déjà prise/);
    manager.addBot('s0', 2);
    expect(() => manager.removeBot('s1', 2)).toThrow(/hôte/);
    manager.removeBot('s0', 2);
    expect(() => manager.removeBot('s0', 2)).toThrow(/Aucun robot/);
  });

  it('fait jouer le robot tout seul, à partir de sa seule vue', () => {
    vi.useFakeTimers();
    const context = makeManager();
    const { manager, last, events } = context;
    manager.createRoom('s0', 'Tom', {});
    manager.addBot('s0', 1);
    manager.startGame('s0');

    const botSeat = last.get('s0')!.room.players.find((player) => player.isBot)!.seat;
    // L'humain ne joue jamais : ses tours expirent, la main revient au robot.
    // Cent vingt tours laissent au robot une soixantaine de mains, largement de
    // quoi rendre l'absence de 6 impossible en pratique.
    for (let step = 0; step < 120; step += 1) {
      vi.advanceTimersByTime(TURN_TIMEOUT_MS);
      if (last.get('s0')!.room.status !== 'playing') break;
    }

    const rolled = events.filter(
      (event: GameEvent) => event.type === 'dice-rolled' && event.seat === botSeat,
    );
    expect(rolled.length).toBeGreaterThan(0);
    // Le robot ne se contente pas de lancer : il sort et déplace ses chevaux,
    // en choisissant parmi les coups que le moteur lui donne.
    expect(events.some((event) => event.type === 'pawn-out' && event.seat === botSeat)).toBe(true);
    expect(last.get('s0')!.game!.pawns[botSeat]!.some((position) => position !== -1)).toBe(true);
  });

  it('attend la fin de l’affichage, puis laisse l’humain partir avec 20 s pleines', () => {
    vi.useFakeTimers();
    delete process.env.LUTOM_BOT_DELAY_MS;
    const payloads: SyncPayload[] = [];
    const manager = new RoomManager({
      toSocket: (socketId, payload) => {
        if (socketId === 's0') payloads.push(payload);
      },
      notice: () => undefined,
    });
    manager.createRoom('s0', 'Tom', {});
    manager.addBot('s0', 1);
    manager.addBot('s0', 2);
    manager.addBot('s0', 3);
    manager.startGame('s0');

    // L'écran de Tom, simulé : chaque lot s'affiche après le précédent.
    let shown = 0;
    let botActions = 0;
    let humanTurns = 0;
    const gaps: number[] = [];
    let seen = 0;
    for (let tick = 0; tick < 4000 && humanTurns < 40; tick += 1) {
      vi.advanceTimersByTime(50);
      for (; seen < payloads.length; seen += 1) {
        const payload = payloads[seen]!;
        if (payload.events.length === 0) continue;
        const first = payload.events[0]!;
        const actor = 'seat' in first ? first.seat : -1;
        if (actor !== 0) {
          // Un robot n'agit jamais pendant que l'écran raconte encore le coup d'avant.
          expect(payload.serverNow).toBeGreaterThanOrEqual(shown);
          botActions += 1;
        }
        shown = Math.max(payload.serverNow, shown) + displayMs(payload.events);
        const game = payload.game!;
        if (game.status === 'playing' && game.current === 0 && payload.room.turnDeadline !== null) {
          gaps.push(payload.room.turnDeadline - shown);
        }
      }
      const last = payloads[payloads.length - 1]!;
      if (last.game?.status !== 'playing') break;
      // Tom joue dès qu'il le peut, sans attendre son échéance.
      if (last.game.current === 0 && Date.now() >= shown) {
        humanTurns += 1;
        if (last.game.phase === 'await-roll') manager.roll('s0');
        else manager.move('s0', last.game.legalMoves[0]!.pawn);
      }
    }
    expect(botActions).toBeGreaterThan(20);
    expect(gaps.length).toBeGreaterThan(10);
    for (const gap of gaps) expect(Math.abs(gap - TURN_TIMEOUT_MS)).toBeLessThanOrEqual(100);
    manager.stop();
  });

  it('fait tenir la place d’un joueur qui quitte une partie en cours', () => {
    const context = seated(3);
    context.manager.startGame('s0');
    const leaving = context.last.get('s0')!.room.players.find((player) => player.seat === 1)!;
    context.manager.leave('s1');

    const room = context.last.get('s0')!.room;
    expect(room.status).toBe('playing');
    expect(room.players).toHaveLength(3);
    expect(room.players.find((player) => player.id === leaving.id)?.isBot).toBe(true);
  });
});

describe('revanche', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuse la revanche tant que la partie court', () => {
    const context = seated(2);
    context.manager.startGame('s0');
    expect(() => context.manager.rematch('s0')).toThrow(/pas terminée/);
    expect(() => context.manager.startGame('s0')).toThrow(/déjà lancée/);
  });

  it('mène une partie jusqu’à la victoire, puis rouvre le salon', () => {
    vi.useFakeTimers();
    const { manager, last } = makeManager();
    // Partie courte : deux chevaux, victoire au premier rentré. Les robots
    // jouent seuls, l'humain laisse filer ses tours.
    manager.createRoom('s0', 'Tom', { deuxChevaux: true, victoireUnCheval: true });
    manager.addBot('s0', 1);
    manager.addBot('s0', 2);
    manager.startGame('s0');

    for (let step = 0; step < 500; step += 1) {
      if (last.get('s0')!.room.status !== 'playing') break;
      vi.advanceTimersByTime(TURN_TIMEOUT_MS);
    }

    const ended = last.get('s0')!;
    expect(ended.room.status).toBe('finished');
    expect(ended.game!.status).toBe('finished');
    expect(ended.game!.winner).not.toBeNull();
    expect(ended.game!.order).toHaveLength(3);
    // Table figée : plus rien ne bouge tant que la revanche n'est pas lancée.
    expect(() => manager.setOptions('s0', {})).toThrow(/en cours/);
    expect(() => manager.setSeat('s0', 1)).toThrow(/en cours/);

    manager.rematch('s0');
    expect(last.get('s0')!.room.status).toBe('lobby');
    expect(last.get('s0')!.game).toBeNull();
    manager.startGame('s0');
    expect(last.get('s0')!.room.status).toBe('playing');
  });

  it('ne rassoit jamais deux joueurs sur le même siège d’une table terminée', () => {
    vi.useFakeTimers();
    const { manager, last } = makeManager();
    const host = manager.createRoom('s0', 'Tom', { deuxChevaux: true, victoireUnCheval: true });
    const guest = manager.joinRoom('s1', host.code, 'Zoé');
    manager.addBot('s0', 2);
    manager.startGame('s0');
    for (let step = 0; step < 500; step += 1) {
      if (last.get('s0')!.room.status !== 'playing') break;
      vi.advanceTimersByTime(TURN_TIMEOUT_MS);
    }
    expect(last.get('s0')!.room.status).toBe('finished');

    // Les sièges d'une table terminée ne sont pas renumérotés : le départ du
    // siège 1 laisse un trou, et le nouveau venu doit le prendre plutôt que de
    // doubler un voisin.
    manager.disconnect('s1');
    expect(last.get('s0')!.room.players.map((player) => player.seat)).toEqual([0, 2]);
    manager.joinRoom('s5', host.code, 'Max');
    const seats = last.get('s0')!.room.players.map((player) => player.seat).sort();
    expect(seats).toEqual([0, 1, 2]);
    expect(guest.playerId).toBeDefined();
  });
});

describe('garde-fous de ressources', () => {
  it('bride sur l’origine, pas sur le socket', () => {
    const { manager } = makeManager();
    // Ouvrir un socket neuf ne coûte rien : le bridage doit suivre la connexion
    // réelle, sinon un seul attaquant sature toutes les tables.
    for (let index = 0; index < 20; index += 1) {
      manager.createRoom(`socket-${String(index)}`, `Tom${String(index)}`, {}, '203.0.113.7');
    }
    expect(() => manager.createRoom('socket-neuf', 'Tom', {}, '203.0.113.7')).toThrow(
      /Trop de tables/,
    );
    // Une autre origine reste servie normalement : vingt tables, c'est le
    // plafond d'une connexion partagée, pas celui du serveur.
    manager.createRoom('socket-autre', 'Zoé', {}, '203.0.113.8');
  });

  it('ne consomme pas de quota quand la création est refusée', () => {
    const { manager } = makeManager();
    for (let index = 0; index < 20; index += 1) {
      manager.createRoom(`socket-${String(index)}`, `Tom${String(index)}`, {}, '198.51.100.4');
    }
    // Quinze refus de suite. Si l'horodatage était enregistré avant le contrôle,
    // le compteur par minute déborderait et l'origine resterait bloquée bien
    // après avoir libéré ses tables : le refus se punirait lui-même.
    for (let index = 0; index < 15; index += 1) {
      expect(() => manager.createRoom(`socket-x${String(index)}`, 'Tom', {}, '198.51.100.4')).toThrow(
        /Trop de tables ouvertes/,
      );
    }
    manager.leave('socket-0');
    manager.createRoom('socket-neuf', 'Tom', {}, '198.51.100.4');
  });

  it('détache le socket de sa table précédente quand il en crée une autre', () => {
    const { manager } = makeManager();
    const first = manager.createRoom('s0', 'Tom', {});
    manager.createRoom('s0', 'Tom', {});
    // La première table n'a plus aucun joueur : elle a été fermée.
    expect(() => manager.joinRoom('s1', first.code, 'Zoé')).toThrow(/Aucune table/);
  });

  it('refuse un code de table mal formé ou inconnu', () => {
    const { manager } = makeManager();
    expect(() => manager.joinRoom('s1', 'TROP_LONG', 'Tom')).toThrow(/Code invalide/);
    expect(() => manager.joinRoom('s1', 'ZZZZ', 'Tom')).toThrow(/Aucune table/);
  });

  it('refuse un pseudo qui n’est pas une chaîne, ou vide', () => {
    const { manager } = makeManager();
    expect(() => manager.createRoom('s0', 42 as never, {})).toThrow(RoomError);
    expect(() => manager.createRoom('s0', '   ', {})).toThrow(/pseudo/);
  });
});
