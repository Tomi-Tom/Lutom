/**
 * Joueur automatique.
 *
 * Le robot ne décide qu'à partir d'une `GameView` : exactement ce qu'un humain
 * assis à sa place verrait. Il ne peut donc pas tricher, et il ne réimplémente
 * aucune règle — il choisit parmi les coups que le moteur lui donne (R146, D31).
 *
 * L'heuristique est volontairement lisible et courte : sortir, capturer,
 * rentrer, sinon pousser le cheval le plus avancé. De quoi remplacer un joueur
 * absent, pas de quoi gagner un tournoi.
 */

import { HOME } from './board.js';
import { elementAt, type Action, type LegalMove } from './types.js';
import type { GameView } from './views.js';

/** Le premier coup d'une liste non vide ; lève si la liste est vide. */
function firstOf(moves: readonly LegalMove[]): LegalMove {
  return elementAt(moves, 0, 'coup');
}

/** Coup qui avance le plus loin, à égalité le cheval de plus petit index. */
function mostAdvanced(moves: readonly LegalMove[]): LegalMove {
  return moves.reduce((best, move) => (move.to > best.to ? move : best), firstOf(moves));
}

/**
 * Coup retenu par le robot, ou `null` s'il n'a rien à jouer — auquel cas le
 * moteur a déjà passé la main tout seul (R91).
 */
export function chooseMove(view: GameView): LegalMove | null {
  const moves = view.legalMoves;
  if (moves.length === 0) return null;

  const exits = moves.filter((move) => move.kind === 'out');
  if (exits.length > 0) return firstOf(exits);

  // Plusieurs prises possibles : celle qui fait le plus avancer le captureur.
  const captures = moves.filter((move) => move.captures !== null);
  if (captures.length > 0) return mostAdvanced(captures);

  const arrivals = moves.filter((move) => move.to === HOME);
  if (arrivals.length > 0) return firstOf(arrivals);

  return mostAdvanced(moves);
}

/** Action à envoyer au moteur pour le compte du robot. */
export function chooseAction(view: GameView): Action {
  if (view.phase === 'await-roll') return { type: 'roll' };
  const move = chooseMove(view);
  if (!move) throw new Error('Aucun coup légal : le moteur aurait dû passer la main');
  return { type: 'move', pawn: move.pawn };
}
