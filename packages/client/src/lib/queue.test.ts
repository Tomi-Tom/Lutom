import { describe, expect, it } from 'vitest';

import {
  createGame,
  createSeededRng,
  DEFAULT_OPTIONS,
  HOME,
  STABLE,
  viewFor,
  type GameEvent,
  type RoomView,
  type SyncPayload,
} from '@lutom/engine';

import { HOLD } from '../anim/tokens.js';
import { displayMs, PACE } from '@lutom/engine';
import { createSyncQueue, expand, type Beat, type Scheduler } from './queue.js';

const room: RoomView = {
  code: 'ABCD',
  status: 'playing',
  options: DEFAULT_OPTIONS,
  hostId: 'host',
  minPlayers: 2,
  maxPlayers: 4,
  players: [],
  turnDeadline: null,
  turnDurationMs: 30_000,
};

/** Charge utile réelle : la vue de partie vient du moteur, pas d'un objet bricolé. */
function payload(events: GameEvent[]): SyncPayload {
  const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, createSeededRng(7));
  return { room, game: viewFor(state, 0), events, serverNow: 1_000 };
}

describe('expand', () => {
  it('termine toujours par un battement de clôture, même sans évènement', () => {
    const beats = expand(payload([]));
    expect(beats).toEqual<Beat[]>([{ event: null, move: null, hold: 0 }]);
  });

  it('rejoue le trajet case par case, sans jamais le recalculer', () => {
    const beats = expand(
      payload([
        { type: 'pawn-moved', seat: 1, pawn: 2, from: 3, to: 6, path: [4, 5, 6] },
      ]),
    );
    expect(beats.slice(0, 3).map((beat) => beat.move?.position)).toEqual([4, 5, 6]);
    expect(beats.slice(0, 3).every((beat) => beat.move?.seat === 1 && beat.move.pawn === 2)).toBe(
      true,
    );
    // Les pas intermédiaires filent, l'arrivée se pose.
    // Trois cases : les deux pas avant l'arrivée sont freinés (`pacing.ts`).
    expect(beats[0]?.hold).toBe(PACE.stepBrake);
    expect(beats[1]?.hold).toBe(PACE.stepBrake);
    expect(beats[2]?.hold).toBe(HOLD['pawn-moved']);
    expect(beats[3]).toEqual({ event: null, move: null, hold: 0 });
  });

  it('numérote chaque case du trajet, même quand un rebond repasse par la même', () => {
    // 60 → 61 → 62 (centre) → 61 → 60 : la position ne suffit pas à dire le rang.
    const beats = expand(
      payload([
        { type: 'pawn-moved', seat: 0, pawn: 0, from: 59, to: 60, path: [60, 61, 62, 61, 60] },
      ]),
    );
    expect(beats.slice(0, 5).map((beat) => beat.step)).toEqual(
      [0, 1, 2, 3, 4].map((index) => ({ index, count: 5 })),
    );
  });

  it('renvoie le cheval mangé à l’écurie et celui qui rentre au centre', () => {
    const beats = expand(
      payload([
        { type: 'pawn-captured', seat: 0, pawn: 3, by: 1 },
        { type: 'pawn-home', seat: 1, pawn: 2 },
      ]),
    );
    expect(beats[0]?.move).toEqual({ seat: 0, pawn: 3, position: STABLE });
    expect(beats[1]?.move).toEqual({ seat: 1, pawn: 2, position: HOME });
  });

  it('donne un battement par lancer, y compris les trois essais', () => {
    const beats = expand(
      payload([
        { type: 'dice-rolled', seat: 0, value: 2, rerollIndex: 0 },
        { type: 'dice-rolled', seat: 0, value: 4, rerollIndex: 1 },
        { type: 'dice-rolled', seat: 0, value: 6, rerollIndex: 2 },
      ]),
    );
    expect(beats).toHaveLength(4);
    expect(beats.every((beat) => beat.move === null)).toBe(true);
  });

  it('comprime les temps de pose sans supprimer d’étape', () => {
    const events: GameEvent[] = [
      { type: 'pawn-moved', seat: 0, pawn: 0, from: 0, to: 2, path: [1, 2] },
      { type: 'pawn-captured', seat: 1, pawn: 0, by: 0 },
    ];
    const full = expand(payload(events));
    const quick = expand(payload(events), 0.25);
    expect(quick).toHaveLength(full.length);
    const sum = (beats: Beat[]) => beats.reduce((total, beat) => total + beat.hold, 0);
    expect(Math.abs(sum(quick) - sum(full) * 0.25)).toBeLessThanOrEqual(3);
    expect(quick[2]?.hold).toBeLessThan(full[2]?.hold ?? 0);
  });

  it('joue le choc d’une prise sur le dernier pas, sans changer la durée totale', () => {
    const events: GameEvent[] = [
      { type: 'pawn-moved', seat: 0, pawn: 0, from: 0, to: 2, path: [1, 2] },
      { type: 'pawn-captured', seat: 1, pawn: 3, by: 0 },
    ];
    const beats = expand(payload(events));
    expect(beats[1]?.impact).toEqual({ seat: 1, pawn: 3 });
    expect(beats[1]?.hold).toBe(PACE.captureImpact);
    expect(beats[0]?.impact).toBeUndefined();
    const total = beats.reduce((sum, beat) => sum + beat.hold, 0);
    expect(total).toBe(displayMs(events));
  });

  it('atterrit quand même si le trajet est vide', () => {
    const beats = expand(
      payload([{ type: 'pawn-moved', seat: 0, pawn: 1, from: 0, to: 5, path: [] }]),
    );
    expect(beats[0]?.move).toEqual({ seat: 0, pawn: 1, position: 5 });
  });
});

/** Planificateur manuel : le temps n'avance que quand le test le décide. */
function manualScheduler() {
  const waiting: { run: () => void }[] = [];
  const scheduler: Scheduler = (run) => {
    const entry = { run };
    waiting.push(entry);
    return () => {
      const index = waiting.indexOf(entry);
      if (index >= 0) waiting.splice(index, 1);
    };
  };
  const tick = (): boolean => {
    const entry = waiting.shift();
    if (entry === undefined) return false;
    entry.run();
    return true;
  };
  return { scheduler, tick, waiting };
}

function recorder() {
  const beats: Beat[] = [];
  const states: SyncPayload[] = [];
  const syncing: boolean[] = [];
  return {
    beats,
    states,
    syncing,
    sink: {
      applyState: (value: SyncPayload) => states.push(value),
      playBeat: (beat: Beat) => beats.push(beat),
      setSyncing: (value: boolean) => syncing.push(value),
    },
  };
}

describe('createSyncQueue', () => {
  it('sert les battements un par un, puis rend la main', () => {
    const clock = manualScheduler();
    const log = recorder();
    const queue = createSyncQueue(log.sink, { scheduler: clock.scheduler });

    queue.push(
      payload([
        { type: 'dice-rolled', seat: 0, value: 3, rerollIndex: 0 },
        { type: 'pawn-moved', seat: 0, pawn: 0, from: 0, to: 3, path: [1, 2, 3] },
      ]),
    );

    // Un seul battement joué : le reste attend son tour.
    expect(log.beats).toHaveLength(1);
    expect(log.states).toHaveLength(1);
    expect(log.syncing.at(-1)).toBe(true);

    while (clock.tick());

    // Un dé, trois pas de trajet, et la clôture.
    expect(log.beats).toHaveLength(5);
    expect(log.beats.at(-1)?.event).toBeNull();
    expect(log.syncing.at(-1)).toBe(false);
    expect(queue.pending()).toBe(0);
  });

  it('empile les charges utiles au lieu de les écraser', () => {
    const clock = manualScheduler();
    const log = recorder();
    const queue = createSyncQueue(log.sink, { scheduler: clock.scheduler });

    queue.push(payload([{ type: 'pawn-out', seat: 0, pawn: 0 }]));
    queue.push(payload([{ type: 'pawn-out', seat: 1, pawn: 0 }]));
    expect(queue.pending()).toBe(1);

    while (clock.tick());

    expect(log.states).toHaveLength(2);
    expect(log.beats.filter((beat) => beat.event?.type === 'pawn-out')).toHaveLength(2);
    expect(log.syncing.at(-1)).toBe(false);
  });

  it('abandonne ce qui reste quand on quitte la table', () => {
    const clock = manualScheduler();
    const log = recorder();
    const queue = createSyncQueue(log.sink, { scheduler: clock.scheduler });

    queue.push(
      payload([{ type: 'pawn-moved', seat: 0, pawn: 0, from: 0, to: 4, path: [1, 2, 3, 4] }]),
    );
    const served = log.beats.length;
    queue.clear();

    expect(clock.waiting).toHaveLength(0);
    expect(log.syncing.at(-1)).toBe(false);
    while (clock.tick());
    expect(log.beats).toHaveLength(served);
  });
});
