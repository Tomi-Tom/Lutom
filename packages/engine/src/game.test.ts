/**
 * Machine à états : phases, relances, trois 6, victoire, immuabilité.
 * Chaque test cite la ou les règles qu'il vérifie.
 */

import { describe, expect, it } from 'vitest';

import { HOME } from './board.js';
import { chooseAction, chooseMove } from './bot.js';
import {
  applyAction,
  createGame,
  DEFAULT_OPTIONS,
  sanitizeOptions,
  timeoutTurn,
} from './game.js';
import { createSeededRng } from './rng.js';
import { IllegalActionError, type GameEvent, type GameState, type Rng, type RoomOptions } from './types.js';
import { viewFor } from './views.js';

const ZERO_RNG: Rng = { nextInt: () => 0 };

/** Dés imposés : le tirage du premier joueur ne consomme pas le script. */
function scriptedRng(dice: readonly number[]): Rng {
  let index = 0;
  return {
    nextInt(maxExclusive: number): number {
      if (maxExclusive !== 6) return 0;
      const value = dice[index];
      if (value === undefined) throw new Error('script de dés épuisé');
      index += 1;
      return value - 1;
    },
  };
}

interface Scene {
  playerCount?: number;
  options?: Partial<RoomOptions>;
  pawns: number[][];
  current?: number;
  sixStreak?: number;
  rerollIndex?: number;
}

function scene({
  playerCount = 2,
  options = {},
  pawns,
  current = 0,
  sixStreak = 0,
  rerollIndex = 0,
}: Scene): GameState {
  const base = createGame(
    { playerCount, options: { ...DEFAULT_OPTIONS, ...options } },
    ZERO_RNG,
  );
  return { ...base, pawns: pawns.map((row) => [...row]), current, sixStreak, rerollIndex };
}

function legalMovesCount(state: GameState): number {
  return viewFor(state, state.current).legalMoves.length;
}

function kinds(events: readonly GameEvent[]): string[] {
  return events.map((event) => event.type);
}

describe('mise en place', () => {
  it('R17, R18 — tous à l’écurie, premier joueur tiré au sort', () => {
    const state = createGame({ playerCount: 4 }, { nextInt: (max) => (max === 4 ? 2 : 0) });
    expect(state.current).toBe(2);
    expect(state.pawns).toEqual([
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
    ]);
    expect(state.phase).toBe('await-roll');
    expect(state.die).toBeNull();
  });

  it('R14 — le nombre de joueurs est borné à 2..4', () => {
    expect(() => createGame({ playerCount: 1 }, ZERO_RNG)).toThrow(IllegalActionError);
    expect(() => createGame({ playerCount: 5 }, ZERO_RNG)).toThrow(IllegalActionError);
  });

  it('R15, R136 — quatre chevaux, ou deux avec la partie courte', () => {
    expect(createGame({ playerCount: 2 }, ZERO_RNG).pawnsPerPlayer).toBe(4);
    expect(
      createGame({ playerCount: 2, options: { deuxChevaux: true } }, ZERO_RNG).pawnsPerPlayer,
    ).toBe(2);
  });

  it('R102 — sanitizeOptions normalise les options du client', () => {
    expect(sanitizeOptions(undefined)).toEqual(DEFAULT_OPTIONS);
    expect(sanitizeOptions({ inconnue: true }).rebond).toBe(true);
    expect(sanitizeOptions({ rebond: false }).rebond).toBe(false);
    expect(() => sanitizeOptions({ rebond: 'oui' })).toThrow(IllegalActionError);
  });

  it('R138 — barrage et aucunSaut sont refusés ensemble, côté serveur', () => {
    expect(() => sanitizeOptions({ barrage: true, aucunSaut: true })).toThrow(IllegalActionError);
    expect(() =>
      createGame({ playerCount: 2, options: { barrage: true, aucunSaut: true } }, ZERO_RNG),
    ).toThrow(IllegalActionError);
    expect(sanitizeOptions({ barrage: true }).barrage).toBe(true);
    expect(sanitizeOptions({ aucunSaut: true }).aucunSaut).toBe(true);
  });
});

describe('structure du tour', () => {
  it('R21, R22 — une action hors de sa phase est illégale', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(() => applyAction(state, { type: 'move', pawn: 0 }, ZERO_RNG)).toThrow(
      IllegalActionError,
    );
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    expect(rolled.phase).toBe('await-move');
    expect(() => applyAction(rolled, { type: 'roll' }, ZERO_RNG)).toThrow(IllegalActionError);
  });

  it('R23 — une action venue d’un autre siège est illégale', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(() => applyAction(state, { type: 'roll' }, ZERO_RNG, 1)).toThrow(IllegalActionError);
    expect(applyAction(state, { type: 'roll' }, scriptedRng([3]), 0).state.phase).toBe(
      'await-move',
    );
  });

  it('R24, R99 — plus aucune action après la fin de la partie', () => {
    const state = scene({ pawns: [[HOME, HOME, HOME, 61], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([1])).state;
    const ended = applyAction(rolled, { type: 'move', pawn: 3 }, ZERO_RNG).state;
    expect(ended.status).toBe('finished');
    expect(() => applyAction(ended, { type: 'roll' }, ZERO_RNG)).toThrow(IllegalActionError);
    expect(() => timeoutTurn(ended, 0, ZERO_RNG)).toThrow(IllegalActionError);
  });

  it('R25, R26 — le dé est tiré par le moteur et annoncé', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([4]));
    expect(step.events).toEqual([{ type: 'dice-rolled', seat: 0, value: 4, rerollIndex: 0 }]);
    expect(step.state.die).toBe(4);
  });

  it('R32 — un cheval hors bornes, rentré ou bloqué est refusé', () => {
    const state = scene({ options: { deuxChevaux: true }, pawns: [[HOME, 10], [-1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    expect(() => applyAction(rolled, { type: 'move', pawn: 2 }, ZERO_RNG)).toThrow(
      IllegalActionError,
    );
    expect(() => applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG)).toThrow(
      IllegalActionError,
    );
    expect(applyAction(rolled, { type: 'move', pawn: 1 }, ZERO_RNG).state.pawns[0]).toEqual([
      HOME,
      13,
    ]);
  });
});

describe('relance et trois 6', () => {
  it('R80, R81 — le 6 fait rejouer, même siège, phase await-roll', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([6])).state;
    expect(rolled.sixStreak).toBe(1);
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved', 'extra-turn']);
    expect(step.state.current).toBe(0);
    expect(step.state.phase).toBe('await-roll');
    expect(step.state.die).toBeNull();
  });

  it('R80 — la sortie sur un 6 fait rejouer elle aussi', () => {
    const state = scene({ options: { troisEssais: false }, pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([6])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-out', 'extra-turn']);
    expect(step.state.current).toBe(0);
  });

  it('R27 — rerollIndex compte les lancers, puis repart de zéro', () => {
    let state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const rng = scriptedRng([6, 6, 3]);
    let step = applyAction(state, { type: 'roll' }, rng);
    expect(step.events).toContainEqual({ type: 'dice-rolled', seat: 0, value: 6, rerollIndex: 0 });
    state = applyAction(step.state, { type: 'move', pawn: 0 }, rng).state;
    step = applyAction(state, { type: 'roll' }, rng);
    expect(step.events).toContainEqual({ type: 'dice-rolled', seat: 0, value: 6, rerollIndex: 1 });
    state = applyAction(step.state, { type: 'move', pawn: 0 }, rng).state;
    expect(state.rerollIndex).toBe(2);
    step = applyAction(state, { type: 'roll' }, rng);
    state = applyAction(step.state, { type: 'move', pawn: 0 }, rng).state;
    expect(state.current).toBe(1);
    expect(state.rerollIndex).toBe(0);
  });

  it('R85, R86, R87 — au 3e 6, le tour est annulé dès le dé et la main passe', () => {
    const state = scene({ pawns: [[22, -1, -1, -1], [-1, -1, -1, -1]], sixStreak: 2 });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([6]));
    // Aucune phase de coup : personne ne choisit un cheval pour rien.
    expect(kinds(step.events)).toEqual(['dice-rolled', 'turn-cancelled', 'turn-passed']);
    expect(step.events[1]).toEqual({ type: 'turn-cancelled', seat: 0, reason: 'three-sixes' });
    expect(step.state.phase).toBe('await-roll');
    expect(step.state.pawns).toEqual(state.pawns);
    expect(step.state.current).toBe(1);
    expect(step.state.sixStreak).toBe(0);
    expect(step.state.rerollIndex).toBe(0);
    expect(step.state.die).toBeNull();
  });

  it('R86 — le 3e 6 ne laisse ni prendre ni rentrer', () => {
    // Le rouge en 10 prendrait le vert en 44, et le rouge en 61 rentrerait.
    const state = scene({ pawns: [[10, 61, -1, -1], [44, -1, -1, -1]], sixStreak: 2 });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([6]));
    expect(step.state.pawns).toEqual(state.pawns);
    expect(kinds(step.events)).not.toContain('pawn-captured');
  });

  it('R86 — une partie enregistrée en phase de coup sur un 3e 6 reste jouable', () => {
    // État que laissait un serveur plus ancien : le coup est vérifié, puis annulé.
    const state = { ...scene({ pawns: [[22, -1, -1, -1], [-1, -1, -1, -1]], sixStreak: 3 }), phase: 'await-move' as const, die: 6 };
    const step = applyAction(state, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['turn-cancelled', 'turn-passed']);
    expect(step.state.pawns).toEqual(state.pawns);
  });

  it('R88 — un 3e 6 sans coup légal annule le tour de la même façon', () => {
    const state = scene({
      options: { rebond: false, troisEssais: false },
      pawns: [[57, 58, 59, 60], [-1, -1, -1, -1]],
      sixStreak: 2,
    });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([6]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'turn-cancelled', 'turn-passed']);
    expect(step.state.current).toBe(1);
  });

  it('R83, R89 — le compteur de 6 repart de zéro au changement de joueur', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [20, -1, -1, -1]], sixStreak: 2 });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    expect(rolled.sixStreak).toBe(0);
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(step.state.current).toBe(1);
    expect(step.state.sixStreak).toBe(0);
  });
});

describe('aucun coup légal', () => {
  it('R90, R91 — le lancer passe la main de lui-même', () => {
    const state = scene({
      options: { rebond: false, troisEssais: false },
      pawns: [[58, 59, 60, 61], [-1, -1, -1, -1]],
    });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([5]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'turn-passed']);
    expect(step.events).toContainEqual({ type: 'turn-passed', seat: 0, reason: 'no-move' });
    expect(step.state.current).toBe(1);
    expect(step.state.phase).toBe('await-roll');
    expect(step.state.die).toBeNull();
  });

  it('R92 — un 6 sans coup légal ne donne pas de relance', () => {
    const state = scene({
      options: { rebond: false, troisEssais: false },
      pawns: [[58, 59, 60, 61], [-1, -1, -1, -1]],
    });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([6]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'turn-passed']);
    expect(step.state.current).toBe(1);
  });

  it('R94 — à l’échéance, le coup du robot est joué à la place du joueur', () => {
    const state = scene({ pawns: [[10, 30, -1, -1], [-1, -1, -1, -1]], rerollIndex: 1 });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    const step = timeoutTurn(rolled, 0, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved']);
    expect(step.state.current).toBe(1);
    expect(step.state.sixStreak).toBe(0);
    expect(step.state.rerollIndex).toBe(0);
    expect(() => timeoutTurn(rolled, 1, ZERO_RNG)).toThrow(IllegalActionError);
  });

  it('R94 — un 6 joué d’office fait rejouer, comme s’il avait été joué à la main', () => {
    const state = scene({
      options: { victoireUnCheval: false },
      pawns: [[10, 30, -1, -1], [-1, -1, -1, -1]],
    });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([6])).state;
    expect(legalMovesCount(rolled)).toBeGreaterThan(1);
    const step = timeoutTurn(rolled, 0, ZERO_RNG);
    expect(kinds(step.events).slice(-1)).toEqual(['extra-turn']);
    expect(step.state.current).toBe(0);
    expect(step.state.phase).toBe('await-roll');
  });

  it('R94 — dé pas encore lancé : il est lancé, puis le coup est joué', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = timeoutTurn(state, 0, scriptedRng([2]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'pawn-moved']);
    expect(step.state.pawns[0]?.[0]).toBe(12);
    expect(step.state.current).toBe(1);
  });

  it('R94 — dé lancé d’office sans coup possible : la main passe, sans plus', () => {
    const state = scene({ options: { troisEssais: false }, pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = timeoutTurn(state, 0, scriptedRng([3]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'turn-passed']);
    expect(step.state.current).toBe(1);
  });

  it('R143 — une fin de tour ordinaire n’émet pas turn-passed', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved']);
    expect(step.state.current).toBe(1);
  });
});

describe('variante troisEssais', () => {
  it('R110, R111 — trois lancers, trois échecs, la main passe', () => {
    const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([1, 2, 3]));
    expect(step.events).toEqual([
      { type: 'dice-rolled', seat: 0, value: 1, rerollIndex: 0 },
      { type: 'dice-rolled', seat: 0, value: 2, rerollIndex: 1 },
      { type: 'dice-rolled', seat: 0, value: 3, rerollIndex: 2 },
      { type: 'turn-passed', seat: 0, reason: 'no-move' },
    ]);
    expect(step.state.current).toBe(1);
  });

  it('R111, R113 — un 6 au deuxième lancer arrête la série et se joue', () => {
    const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([4, 6]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'dice-rolled']);
    expect(step.state.phase).toBe('await-move');
    expect(step.state.die).toBe(6);
    expect(step.state.sixStreak).toBe(1);
    const played = applyAction(step.state, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(played.events)).toEqual(['pawn-out', 'extra-turn']);
  });

  it('R112 — sans objet dès qu’un cheval est en piste', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([2]));
    expect(kinds(step.events)).toEqual(['dice-rolled']);
  });

  it('R112 — un cheval au centre ne compte pas comme en piste', () => {
    const state = scene({ pawns: [[HOME, -1, -1, -1], [-1, -1, -1, -1]] });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([1, 2, 3]));
    expect(kinds(step.events)).toEqual([
      'dice-rolled',
      'dice-rolled',
      'dice-rolled',
      'turn-passed',
    ]);
  });

  it('R118 — avec sortie1ou6, la série s’arrête sur un 1', () => {
    const state = scene({
      options: { sortie1ou6: true },
      pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    const step = applyAction(state, { type: 'roll' }, scriptedRng([3, 1]));
    expect(kinds(step.events)).toEqual(['dice-rolled', 'dice-rolled']);
    expect(step.state.die).toBe(1);
  });
});

describe('variante sortie1ou6', () => {
  it('R115, R117 — sortir sur un 1 ne fait pas rejouer', () => {
    const state = scene({
      options: { sortie1ou6: true, troisEssais: false },
      pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([1])).state;
    expect(rolled.sixStreak).toBe(0);
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-out']);
    expect(step.state.current).toBe(1);
    expect(step.state.pawns[0]).toEqual([0, -1, -1, -1]);
  });
});

describe('ordre des événements', () => {
  it('R141 — pawn-moved, puis capture, puis relance', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [44, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([6])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved', 'pawn-captured', 'extra-turn']);
    expect(step.events[1]).toEqual({ type: 'pawn-captured', seat: 1, pawn: 0, by: 0 });
    expect(step.state.pawns[1]).toEqual([-1, -1, -1, -1]);
  });

  it('R141, R108 — pawn-moved puis pawn-bounced', () => {
    const state = scene({ pawns: [[59, -1, -1, -1], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([5])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved', 'pawn-bounced']);
    expect(step.events[1]).toEqual({ type: 'pawn-bounced', seat: 0, pawn: 0, overshoot: 2 });
    expect(step.state.pawns[0]).toEqual([60, -1, -1, -1]);
  });

  it('R68, R141 — pawn-moved puis pawn-home', () => {
    // victoireUnCheval: false explicite — ce test vérifie l'évènement d'un
    // cheval qui rentre seul, pas la fin de partie (tâche 4.1 : le premier
    // cheval rentré gagne par défaut depuis DEFAULT_OPTIONS).
    const state = scene({ pawns: [[60, 10, -1, -1], [-1, -1, -1, -1]], options: { victoireUnCheval: false } });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([2])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved', 'pawn-home']);
    expect(step.state.pawns[0]).toEqual([HOME, 10, -1, -1]);
  });

  it('R48 — le trajet accompagne toujours pawn-moved', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    const moved = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG).events[0];
    expect(moved).toEqual({
      type: 'pawn-moved',
      seat: 0,
      pawn: 0,
      from: 10,
      to: 13,
      path: [11, 12, 13],
    });
  });
});

describe('fin de partie', () => {
  it('R95, R96, R100 — la partie s’arrête quand tous les chevaux sont rentrés', () => {
    const state = scene({ pawns: [[HOME, HOME, HOME, 56], [10, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([6])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 3 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved', 'pawn-home', 'game-end']);
    expect(step.state.status).toBe('finished');
    expect(step.state.winner).toBe(0);
  });

  it('R82 — aucune relance quand la partie se termine sur un 6', () => {
    const state = scene({ pawns: [[HOME, HOME, HOME, 56], [10, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([6])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 3 }, ZERO_RNG);
    expect(kinds(step.events)).not.toContain('extra-turn');
  });

  it('R98 — order classe le gagnant puis les autres par avancement', () => {
    const state = scene({
      playerCount: 3,
      pawns: [[HOME, HOME, HOME, 61], [HOME, 10, -1, -1], [30, -1, -1, -1]],
    });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([1])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 3 }, ZERO_RNG);
    const end = step.events[step.events.length - 1];
    expect(end).toEqual({ type: 'game-end', winner: 0, order: [0, 1, 2] });
    expect(step.state.order).toEqual([0, 1, 2]);
  });

  it('R137 — victoireUnCheval termine dès le premier pawn-home', () => {
    const state = scene({
      options: { victoireUnCheval: true },
      pawns: [[61, -1, -1, -1], [-1, -1, -1, -1]],
    });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([1])).state;
    const step = applyAction(rolled, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(kinds(step.events)).toEqual(['pawn-moved', 'pawn-home', 'game-end']);
    expect(step.state.winner).toBe(0);
  });
});

describe('contrat du moteur', () => {
  it('R144 — l’état reçu n’est jamais muté', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [40, -1, -1, -1]] });
    const before = structuredClone(state);
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([2]));
    expect(state).toEqual(before);
    const played = applyAction(rolled.state, { type: 'move', pawn: 0 }, ZERO_RNG);
    expect(rolled.state).toEqual({ ...before, die: 2, phase: 'await-move', rerollIndex: 1 });
    expect(played.state.pawns[1]).toEqual([-1, -1, -1, -1]);
  });

  it('R152 — une action move ne consomme jamais le Rng', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    const forbidden: Rng = {
      nextInt: () => {
        throw new Error('le Rng ne doit pas être consommé');
      },
    };
    expect(() => applyAction(rolled, { type: 'move', pawn: 0 }, forbidden)).not.toThrow();
  });

  it('R151 — une graine fixe rejoue la même partie', () => {
    const play = (): GameEvent[] => {
      const rng = createSeededRng(4242);
      let state = createGame({ playerCount: 3 }, rng);
      const events: GameEvent[] = [];
      for (let step = 0; step < 200 && state.status === 'playing'; step += 1) {
        if (state.phase === 'await-roll') {
          const rolled = applyAction(state, { type: 'roll' }, rng);
          events.push(...rolled.events);
          state = rolled.state;
        } else {
          const view = viewFor(state, state.current);
          const first = view.legalMoves[0];
          if (!first) throw new Error('coup manquant');
          const played = applyAction(state, { type: 'move', pawn: first.pawn }, rng);
          events.push(...played.events);
          state = played.state;
        }
      }
      return events;
    };
    expect(play()).toEqual(play());
  });

  it('R149, R150 — la vue n’expose le dé qu’une fois lancé', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(viewFor(state, 1).die).toBeNull();
    expect(viewFor(state, 1).legalMoves).toEqual([]);
    const rolled = applyAction(state, { type: 'roll' }, scriptedRng([3])).state;
    expect(viewFor(rolled, 0).die).toBe(3);
    expect(viewFor(rolled, 0).legalMoves).toHaveLength(1);
    // Un autre siège voit le dé, mais aucun coup : ce n'est pas son tour.
    expect(viewFor(rolled, 1).legalMoves).toEqual([]);
    expect(() => viewFor(rolled, 2)).toThrow(RangeError);
  });
});

describe('bot', () => {
  /** Amène l'état en phase de coup avec le dé voulu. */
  function withDie(state: GameState, die: number): GameState {
    return applyAction(state, { type: 'roll' }, scriptedRng([die])).state;
  }

  it('R146 — le bot ne consomme que la vue, jamais l’état', () => {
    const state = withDie(scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] }), 3);
    const view = viewFor(state, 0);
    expect(chooseAction(view)).toEqual({ type: 'move', pawn: 0 });
    expect(chooseAction(viewFor(state, 0))).toEqual(chooseAction(view));
  });

  it('en partie longue, sort sur un 6 quand rien ne presse', () => {
    const state = withDie(
      scene({ options: { victoireUnCheval: false }, pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] }),
      6,
    );
    expect(chooseMove(viewFor(state, 0))?.kind).toBe('out');
  });

  it('capture quand aucune sortie n’est ouverte', () => {
    // Le vert en 51 occupe la case que le rouge atteint en 23.
    const state = withDie(scene({ pawns: [[10, 20, -1, -1], [51, -1, -1, -1]] }), 3);
    const move = chooseMove(viewFor(state, 0));
    expect(move?.pawn).toBe(1);
    expect(move?.captures).toEqual({ seat: 1, pawn: 0 });
  });

  it('rentre un cheval avant de pousser les autres', () => {
    const state = withDie(scene({ pawns: [[59, 10, -1, -1], [-1, -1, -1, -1]] }), 3);
    expect(chooseMove(viewFor(state, 0))?.to).toBe(HOME);
  });

  it('à défaut, avance le cheval le plus avancé', () => {
    const state = withDie(scene({ pawns: [[10, 30, -1, -1], [-1, -1, -1, -1]] }), 3);
    expect(chooseMove(viewFor(state, 0))?.pawn).toBe(1);
  });

  it('demande un lancer tant que le dé n’est pas tombé', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(chooseAction(viewFor(state, 0))).toEqual({ type: 'roll' });
    expect(chooseMove(viewFor(state, 0))).toBeNull();
  });
});
