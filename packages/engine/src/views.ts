/**
 * Vue d'un joueur sur la partie.
 *
 * Aux petits chevaux, presque tout est public : la position des chevaux se lit
 * sur le plateau. La seule information à protéger est le dé, qui n'existe pas
 * avant d'être lancé. `viewFor` est donc écrite comme une projection explicite
 * plutôt que par omission, pour que l'ajout d'un futur champ caché à `GameState`
 * ne fuite pas par inadvertance (R149).
 */

import { legalMoves } from './rules.js';
import { elementAt, type GameState, type LegalMove, type RoomOptions, type TurnPhase } from './types.js';

export interface GameView {
  /** Siège du destinataire. */
  seat: number;
  playerCount: number;
  pawnsPerPlayer: number;
  quadrants: number[];
  /** Positions de tous les chevaux : information publique. */
  pawns: number[][];
  current: number;
  phase: TurnPhase;
  /** `null` tant que le dé n'a pas été lancé : jamais de valeur à l'avance. */
  die: number | null;
  sixStreak: number;
  rerollIndex: number;
  options: RoomOptions;
  status: 'playing' | 'finished';
  winner: number | null;
  order: number[];
  /** Coups jouables ici et maintenant ; vide si ce n'est pas son tour. */
  legalMoves: LegalMove[];
}

export function viewFor(state: GameState, seat: number): GameView {
  elementAt(state.quadrants, seat, 'siège');
  // Le dé n'ouvre des coups qu'au joueur courant, et seulement une fois lancé.
  const playable =
    state.status === 'playing' && state.phase === 'await-move' && state.current === seat
      ? state.die
      : null;
  return {
    seat,
    playerCount: state.playerCount,
    pawnsPerPlayer: state.pawnsPerPlayer,
    quadrants: [...state.quadrants],
    pawns: state.pawns.map((row) => [...row]),
    current: state.current,
    phase: state.phase,
    die: state.die,
    sixStreak: state.sixStreak,
    rerollIndex: state.rerollIndex,
    options: { ...state.options },
    status: state.status,
    winner: state.winner,
    order: [...state.order],
    legalMoves: playable === null ? [] : legalMoves(state, seat, playable),
  };
}
