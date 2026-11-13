/**
 * Robot : les fautes qu'un joueur voit (constats 1 et 6 de l'audit des règles).
 * Victoire, prise et arrivée passent avant la sortie ; un coup sûr passe avant
 * un coup qui met un cheval en prise ; l'aléa ne touche que les coups ordinaires.
 */

import { describe, expect, it } from 'vitest';

import { HOME } from './board.js';
import { BOT_STYLES, chooseAction, chooseMove, styleFor, threatAt } from './bot.js';
import { applyAction, createGame, DEFAULT_OPTIONS } from './game.js';
import { createSeededRng } from './rng.js';
import type { GameState, Rng, RoomOptions } from './types.js';
import { viewFor } from './views.js';

const ZERO_RNG: Rng = { nextInt: () => 0 };

/** Partie posée en phase de coup, dé imposé. */
function atMove(
  pawns: number[][],
  die: number,
  options: Partial<RoomOptions> = {},
  sixStreak = die === 6 ? 1 : 0,
): GameState {
  const base = createGame(
    { playerCount: pawns.length, options: { ...DEFAULT_OPTIONS, ...options } },
    ZERO_RNG,
  );
  return { ...base, pawns, current: 0, phase: 'await-move', die, sixStreak };
}

/** Un aléa qui dit toujours « oui, fais un écart ». */
const ALWAYS_WANDER: Rng = { nextInt: () => 0 };

describe('robot — priorités', () => {
  it('gagne plutôt que de sortir un cheval (repro D de l’audit)', () => {
    const state = atMove([[56, -1, -1, -1], [30, -1, -1, -1]], 6);
    expect(chooseMove(viewFor(state, 0))?.to).toBe(HOME);
    expect(chooseMove(viewFor(state, 0), { rng: ALWAYS_WANDER })?.to).toBe(HOME);
  });

  it('mange plutôt que de sortir, sur un 6', () => {
    // Rouge en 10 + 6 = 16 ; vert en 44 occupe la case plateau 16 (14×2 + 44 − 56).
    const state = atMove([[10, -1, -1, -1], [44, -1, -1, -1]], 6, { victoireUnCheval: false });
    const move = chooseMove(viewFor(state, 0), { rng: ALWAYS_WANDER });
    expect(move?.captures).toEqual({ seat: 1, pawn: 0 });
  });

  it('entre deux prises, mange la victime la plus avancée', () => {
    // Vert : un cheval en 40 (plateau 12) et un en 50 (plateau 22).
    const state = atMove([[9, 19, -1, -1], [40, 50, -1, -1]], 3, { victoireUnCheval: false });
    expect(chooseMove(viewFor(state, 0))?.captures).toEqual({ seat: 1, pawn: 1 });
  });

  it('rentre un cheval plutôt que de sortir, en partie longue', () => {
    const state = atMove([[56, 10, -1, -1], [-1, -1, -1, -1]], 6, { victoireUnCheval: false });
    expect(chooseMove(viewFor(state, 0), { rng: ALWAYS_WANDER })?.to).toBe(HOME);
  });

  it('met à l’abri un cheval menacé', () => {
    // Le vert en 34 (plateau 6) talonne le rouge en 8 ; le rouge en 30 est tranquille.
    const state = atMove([[8, 30, -1, -1], [34, -1, -1, -1]], 5, { victoireUnCheval: false });
    const view = viewFor(state, 0);
    expect(threatAt(view, 0, 8, 0)).toBeGreaterThan(0);
    expect(chooseMove(view)?.pawn).toBe(0);
  });

  it('ne se pose pas à portée d’un adversaire quand un coup sûr existe', () => {
    // Avancer le cheval de tête (20 → 23) le poserait 3 cases devant le vert
    // en 49 (plateau 21) ; avancer l'autre (2 → 5) ne risque rien.
    const state = atMove([[2, 20, -1, -1], [49, -1, -1, -1]], 3, { victoireUnCheval: false });
    const view = viewFor(state, 0);
    expect(threatAt(view, 0, 23, 1)).toBeGreaterThan(0);
    expect(threatAt(view, 0, 5, 0)).toBe(0);
    expect(chooseMove(view)?.pawn).toBe(0);
  });

  it('demande un lancer tant que le dé n’est pas tombé', () => {
    const base = createGame({ playerCount: 2 }, ZERO_RNG);
    expect(chooseAction(viewFor({ ...base, current: 0 }, 0))).toEqual({ type: 'roll' });
  });

  it('les tempéraments existent pour chaque robot de la maison, neutre sinon', () => {
    expect(Object.keys(BOT_STYLES)).toEqual(['Caramel', 'Éclair', 'Tempête', 'Bijou', 'Fripon', 'Pompon']);
    expect(styleFor('Alice')).toEqual({ appetit: 1, prudence: 1 });
  });
});

describe('robot — sur des parties entières', () => {
  /** Joue `games` parties entre robots et compte les fautes visibles. */
  function audit(playerCount: number, options: Partial<RoomOptions>, games: number) {
    let missedWins = 0;
    let missedCaptures = 0;
    let decisions = 0;
    let wanders = 0;
    for (let game = 0; game < games; game += 1) {
      const rng = createSeededRng(7000 + game);
      const botRng = createSeededRng(9000 + game);
      let state = createGame({ playerCount, options: { ...DEFAULT_OPTIONS, ...options } }, rng);
      while (state.status === 'playing') {
        const seat = state.current;
        if (state.phase === 'await-roll') {
          state = applyAction(state, { type: 'roll' }, rng).state;
          continue;
        }
        const view = viewFor(state, seat);
        const move = chooseMove(view, { rng: botRng });
        if (!move) throw new Error('coup attendu');
        const needed = state.options.victoireUnCheval ? 1 : state.pawnsPerPlayer;
        const home = view.pawns[seat]?.filter((p) => p === HOME).length ?? 0;
        if (view.legalMoves.some((m) => m.to === HOME && home + 1 >= needed) && move.to !== HOME) {
          missedWins += 1;
        }
        if (view.legalMoves.some((m) => m.captures) && !move.captures && move.to !== HOME) {
          missedCaptures += 1;
        }
        if (view.legalMoves.length > 1) {
          decisions += 1;
          if (move !== chooseMove(view) && move.pawn !== chooseMove(view)?.pawn) wanders += 1;
        }
        state = applyAction(state, { type: 'move', pawn: move.pawn }, rng).state;
      }
    }
    return { missedWins, missedCaptures, decisions, wanders };
  }

  it('sur 1 000 parties à 4 robots, aucune victoire ratée', () => {
    const result = audit(4, {}, 1000);
    expect(result.missedWins).toBe(0);
  });

  it('ne laisse presque jamais passer une prise, et reste un peu imprévisible', () => {
    const result = audit(4, { victoireUnCheval: false }, 100);
    // Une prise ne cède que devant un suicide manifeste : moins d'une fois sur mille.
    expect(result.missedCaptures / result.decisions).toBeLessThan(0.001);
    // Un écart de temps en temps, jamais une habitude.
    expect(result.wanders / result.decisions).toBeGreaterThan(0.005);
    expect(result.wanders / result.decisions).toBeLessThan(0.1);
  });
});
