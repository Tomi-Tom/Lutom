/**
 * Le tour affiché n'avance qu'avec le récit.
 *
 * Audit de la table, constats 1 et 2 : l'écran de fin s'ouvrait au premier pas
 * du cheval gagnant, et « À vous » s'affichait jusqu'à 3,9 s avant la fin du
 * coup de l'adversaire. On rejoue ici la vraie file sur le vrai magasin.
 */
import { afterEach, describe, expect, it } from 'vitest';

import {
  createGame,
  createSeededRng,
  DEFAULT_OPTIONS,
  viewFor,
  type GameEvent,
  type GameView,
  type RoomView,
  type SyncPayload,
} from '@lutom/engine';

import { createSyncQueue, type Scheduler } from './queue.js';
import { useStore } from './store.js';

const room: RoomView = {
  code: 'ABCD',
  status: 'playing',
  options: DEFAULT_OPTIONS,
  hostId: 'host',
  minPlayers: 2,
  maxPlayers: 4,
  players: [],
  turnDeadline: null,
  turnDurationMs: 20_000,
};

function view(patch: Partial<GameView>): GameView {
  const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, createSeededRng(3));
  return { ...viewFor(state, 0), ...patch };
}

function payload(game: GameView, events: GameEvent[]): SyncPayload {
  return { room, game, events, serverNow: 1_000 };
}

function harness() {
  const waiting: (() => void)[] = [];
  const scheduler: Scheduler = (run) => {
    waiting.push(run);
    return () => undefined;
  };
  const store = useStore.getState();
  const queue = createSyncQueue(
    { applyState: store.applyState, playBeat: store.playBeat, setSyncing: store.setSyncing },
    { scheduler },
  );
  const tick = () => waiting.shift()?.();
  return { queue, tick, waiting };
}

afterEach(() => useStore.getState().reset());

describe('tour affiché', () => {
  it('ne passe la main qu’à la fin du coup raconté', () => {
    const { queue, tick, waiting } = harness();
    queue.push(payload(view({ current: 0, phase: 'await-move' }), []));
    expect(useStore.getState().shown?.current).toBe(0);

    // Le serveur a déjà donné la main au siège 1 ; le cheval du siège 0 marche encore.
    queue.push(
      payload(view({ current: 1, phase: 'await-roll' }), [
        { type: 'pawn-moved', seat: 0, pawn: 0, from: 0, to: 3, path: [1, 2, 3] },
      ]),
    );
    expect(useStore.getState().game?.current).toBe(1);
    expect(useStore.getState().shown?.current).toBe(0);
    tick();
    tick();
    expect(useStore.getState().shown?.current).toBe(0);
    while (waiting.length > 0) tick();
    expect(useStore.getState().shown).toMatchObject({ current: 1, phase: 'await-roll' });
  });

  it('n’ouvre la fin qu’après l’arrivée au centre et la pose de victoire', () => {
    const { queue, tick, waiting } = harness();
    queue.push(payload(view({ current: 0 }), []));
    queue.push(
      payload(view({ status: 'finished', winner: 0 }), [
        { type: 'pawn-moved', seat: 0, pawn: 0, from: 55, to: 57, path: [56, 57] },
        { type: 'pawn-home', seat: 0, pawn: 0 },
        { type: 'game-end', winner: 0, order: [0, 1] },
      ]),
    );
    const seen: string[] = [];
    while (waiting.length > 0) {
      const state = useStore.getState();
      seen.push(`${state.beat?.event.type ?? 'clôture'}:${state.shown?.status ?? '-'}`);
      tick();
    }
    seen.push(`${useStore.getState().beat?.event.type ?? 'clôture'}:${useStore.getState().shown?.status ?? '-'}`);
    expect(seen).toEqual([
      'pawn-moved:playing',
      'pawn-moved:playing',
      'pawn-home:playing',
      'game-end:playing',
      'clôture:finished',
    ]);
  });
});
