/**
 * Option `escalierAuChiffre` (R138 bis) : arrêt pile au pied de l'échelle,
 * chaque marche au chiffre inscrit, un 6 pour le centre. Désactivée par défaut.
 */

import { describe, expect, it } from 'vitest';

import { HOME } from './board.js';
import { chooseMove } from './bot.js';
import { applyAction, createGame, DEFAULT_OPTIONS, sanitizeOptions } from './game.js';
import { createSeededRng } from './rng.js';
import { legalMoves } from './rules.js';
import type { GameState, RoomOptions } from './types.js';
import { viewFor } from './views.js';

const ESCALIER: Partial<RoomOptions> = { escalierAuChiffre: true };

function scene(pawns: number[][], options: Partial<RoomOptions> = ESCALIER): GameState {
  const base = createGame(
    { playerCount: pawns.length, options: { ...DEFAULT_OPTIONS, ...options } },
    { nextInt: () => 0 },
  );
  return { ...base, pawns, current: 0 };
}

const moveOf = (state: GameState, die: number, pawn = 0) =>
  legalMoves(state, 0, die).find((move) => move.pawn === pawn);

describe('escalier au chiffre', () => {
  it('est désactivé par défaut, et les défauts ne changent pas', () => {
    expect(DEFAULT_OPTIONS.escalierAuChiffre).toBe(false);
    expect(sanitizeOptions({}).escalierAuChiffre).toBe(false);
    expect(sanitizeOptions({ escalierAuChiffre: true }).escalierAuChiffre).toBe(true);
    // Sans l'option, l'escalier se monte par addition (R40-R42).
    expect(moveOf(scene([[52, -1, -1, -1], [-1, -1, -1, -1]], {}), 6)?.to).toBe(58);
  });

  it('impose l’arrêt pile au pied de l’échelle', () => {
    const state = scene([[52, -1, -1, -1], [-1, -1, -1, -1]]);
    expect(moveOf(state, 3)?.to).toBe(55);
    expect(moveOf(state, 3)?.path).toEqual([53, 54, 55]);
    expect(moveOf(state, 4)).toBeUndefined();
    expect(moveOf(state, 6)).toBeUndefined();
  });

  it('monte chaque marche avec son chiffre, puis un 6 pour le centre', () => {
    for (let step = 0; step <= 6; step += 1) {
      const from = 55 + step;
      const needed = Math.min(step + 1, 6);
      const state = scene([[from, -1, -1, -1], [-1, -1, -1, -1]]);
      for (let die = 1; die <= 6; die += 1) {
        const move = moveOf(state, die);
        if (die === needed) {
          expect(move, `marche ${String(step)}, dé ${String(die)}`).toMatchObject({
            to: from + 1,
            path: [from + 1],
            bounced: false,
            captures: null,
          });
        } else {
          expect(move, `marche ${String(step)}, dé ${String(die)}`).toBeUndefined();
        }
      }
    }
  });

  it('ne monte pas sur une marche déjà occupée par un allié', () => {
    const state = scene([[56, 57, -1, -1], [-1, -1, -1, -1]]);
    expect(moveOf(state, 2, 0)).toBeUndefined();
  });

  it('mange encore en tombant pile sur le pied de l’échelle', () => {
    // Vert en 27 : plateau (28 + 27) % 56 = 55, le pied de l'échelle rouge.
    const state = scene([[50, -1, -1, -1], [27, -1, -1, -1]]);
    expect(moveOf(state, 5)?.captures).toEqual({ seat: 1, pawn: 0 });
  });

  it('un 6 au centre gagne et ne fait pas rejouer ; un 6 sur la marche 6 fait rejouer', () => {
    const won = applyAction(
      { ...scene([[61, -1, -1, -1], [-1, -1, -1, -1]]), phase: 'await-move', die: 6, sixStreak: 1 },
      { type: 'move', pawn: 0 },
      createSeededRng(1),
    );
    expect(won.events.map((event) => event.type)).toEqual(['pawn-moved', 'pawn-home', 'game-end']);
    const climb = applyAction(
      {
        ...scene([[60, -1, -1, -1], [-1, -1, -1, -1]], { ...ESCALIER, victoireUnCheval: false }),
        phase: 'await-move',
        die: 6,
        sixStreak: 1,
      },
      { type: 'move', pawn: 0 },
      createSeededRng(1),
    );
    expect(climb.state.pawns[0]?.[0]).toBe(61);
    expect(climb.events.map((event) => event.type)).toContain('extra-turn');
  });

  it('les parties finissent, et durent plus longtemps qu’à l’addition', () => {
    const rolls = (options: Partial<RoomOptions>) => {
      let total = 0;
      for (let seed = 0; seed < 60; seed += 1) {
        const rng = createSeededRng(seed);
        let state = createGame({ playerCount: 2, options: { ...DEFAULT_OPTIONS, ...options } }, rng);
        for (let guard = 0; state.status === 'playing'; guard += 1) {
          if (guard > 20_000) throw new Error('partie sans fin');
          const view = viewFor(state, state.current);
          const step =
            state.phase === 'await-roll'
              ? applyAction(state, { type: 'roll' }, rng)
              : applyAction(state, { type: 'move', pawn: chooseMove(view)!.pawn }, rng);
          total += step.events.filter((event) => event.type === 'dice-rolled').length;
          state = step.state;
        }
        expect(state.pawns[state.winner ?? 0]).toContain(HOME);
      }
      return total;
    };
    expect(rolls(ESCALIER)).toBeGreaterThan(rolls({}));
  });
});
