/**
 * Coups légaux.
 *
 * `legalMoves` est la source de vérité unique du jeu : le serveur y valide les
 * actions, le client y grise les chevaux injouables, le bot et l'autoplay y
 * puisent leurs coups. Aucun de ces consommateurs ne redit la règle (R146).
 *
 * Toutes les fonctions de ce fichier sont pures et ne consomment jamais le
 * `Rng` (R148).
 */

import {
  boardIndex,
  HOME,
  isOnTrack,
  LADDER,
  LADDER_START,
  LAST_TRACK,
  QUARTER,
  STABLE,
} from './board.js';
import { elementAt, type GameState, type LegalMove, type PawnRef, type RoomOptions } from './types.js';

/** Valeurs de dé qui ouvrent l'écurie (R33, R114). */
export function sortieValues(options: RoomOptions): readonly number[] {
  return options.sortie1ou6 ? [1, 6] : [6];
}

export function quadrantOf(state: GameState, seat: number): number {
  return elementAt(state.quadrants, seat, 'siège');
}

export function pawnsOf(state: GameState, seat: number): readonly number[] {
  return elementAt(state.pawns, seat, 'siège');
}

export function pawnAt(state: GameState, seat: number, pawn: number): number {
  return elementAt(pawnsOf(state, seat), pawn, 'cheval');
}

/** Vrai si le siège a au moins un cheval sur le circuit ou dans l'échelle (R112). */
export function hasPawnInPlay(state: GameState, seat: number): boolean {
  return pawnsOf(state, seat).some((position) => position >= 0 && position < HOME);
}

/** Nombre de chevaux rentrés au centre. */
export function homeCount(state: GameState, seat: number): number {
  return pawnsOf(state, seat).filter((position) => position === HOME).length;
}

/**
 * Chevaux qui partagent la position `position`, exprimée dans le repère de
 * `seat`.
 *
 * Le centre ne renvoie jamais personne : il accueille sans limite les chevaux
 * d'une même couleur et ne bloque donc ni l'arrivée ni le passage (R11, R128).
 */
export function occupantsAt(state: GameState, seat: number, position: number): PawnRef[] {
  if (position >= HOME) return [];
  const found: PawnRef[] = [];
  if (position >= LADDER_START) {
    // L'échelle est privée : seuls des chevaux de la couleur peuvent s'y trouver (R10).
    const pawns = pawnsOf(state, seat);
    for (let pawn = 0; pawn < pawns.length; pawn += 1) {
      if (elementAt(pawns, pawn, 'cheval') === position) found.push({ seat, pawn });
    }
    return found;
  }
  const cell = boardIndex(quadrantOf(state, seat), position);
  for (let other = 0; other < state.pawns.length; other += 1) {
    const pawns = pawnsOf(state, other);
    const quadrant = quadrantOf(state, other);
    for (let pawn = 0; pawn < pawns.length; pawn += 1) {
      const p = elementAt(pawns, pawn, 'cheval');
      if (isOnTrack(p) && boardIndex(quadrant, p) === cell) found.push({ seat: other, pawn });
    }
  }
  return found;
}

/**
 * Vrai si la case visée est le refuge d'une autre couleur en jeu (R132, R133).
 * Les quadrants sans joueur ne protègent rien : la protection suit le joueur,
 * pas la géométrie (D9).
 */
function isForeignSanctuary(state: GameState, seat: number, position: number): boolean {
  if (!state.options.sortieProtegee) return false;
  const cell = boardIndex(quadrantOf(state, seat), position);
  if (cell % QUARTER !== 0) return false;
  const quadrant = cell / QUARTER;
  for (let other = 0; other < state.quadrants.length; other += 1) {
    if (other !== seat && quadrantOf(state, other) === quadrant) return true;
  }
  return false;
}

/** Positions du circuit où le siège tient un barrage, dans son repère (R119). */
export function barrageCells(state: GameState, seat: number): Set<number> {
  const walls = new Set<number>();
  if (!state.options.barrage) return walls;
  const seen = new Set<number>();
  for (const position of pawnsOf(state, seat)) {
    if (!isOnTrack(position)) continue;
    if (seen.has(position)) walls.add(position);
    seen.add(position);
  }
  return walls;
}

/**
 * Trajet complet d'un déplacement, arrivée incluse et départ exclu (R48).
 * Au-delà du centre, le trajet monte puis redescend, le centre ne figurant
 * qu'une fois (R105).
 */
export function pathOf(from: number, die: number): number[] {
  const target = from + die;
  const path: number[] = [];
  for (let position = from + 1; position <= Math.min(target, HOME); position += 1) {
    path.push(position);
  }
  for (let position = HOME - 1; position >= 2 * HOME - target; position -= 1) {
    path.push(position);
  }
  return path;
}

/**
 * Occupants d'une position, le cheval qui bouge exclu.
 *
 * Un rebond peut repasser par sa propre case, voire y atterrir : le cheval ne
 * doit pas se bloquer lui-même, il a quitté la case avant d'y revenir.
 */
function othersAt(state: GameState, seat: number, pawn: number, position: number): PawnRef[] {
  return occupantsAt(state, seat, position).filter(
    (ref) => ref.seat !== seat || ref.pawn !== pawn,
  );
}

/**
 * Vérifie les cases traversées, arrivée exclue.
 *
 * Sans variante, il n'y a rien à vérifier : on saute librement, seule la case
 * d'arrivée compte (R44).
 */
function canTraverse(
  state: GameState,
  seat: number,
  pawn: number,
  path: readonly number[],
): boolean {
  const { aucunSaut, barrage } = state.options;
  if (!aucunSaut && !barrage) return true;
  for (let index = 0; index < path.length - 1; index += 1) {
    const position = elementAt(path, index, 'case');
    const occupants = othersAt(state, seat, pawn, position);
    if (occupants.length === 0) continue;
    if (aucunSaut) return false; // R126 : alliés comme adverses
    if (occupants.filter((ref) => ref.seat !== seat).length >= 2) return false; // R121
  }
  return true;
}

/** Coup de sortie d'écurie, ou `null` si la sortie est fermée. */
function exitMove(state: GameState, seat: number, pawn: number, die: number): LegalMove | null {
  if (!sortieValues(state.options).includes(die)) return null;
  const occupants = occupantsAt(state, seat, 0);
  // Interdiction inconditionnelle : un barrage ne se forme jamais par une sortie (R35, D7).
  if (occupants.some((ref) => ref.seat === seat)) return null;
  const foes = occupants.filter((ref) => ref.seat !== seat);
  if (foes.length >= 2) return null; // barrage adverse, incapturable (R121)
  return {
    pawn,
    kind: 'out',
    from: STABLE,
    to: 0,
    path: [0],
    bounced: false,
    captures: foes[0] ?? null,
  };
}

/** Coup d'avance d'un cheval déjà en jeu, ou `null` s'il est bloqué. */
function advanceMove(
  state: GameState,
  seat: number,
  pawn: number,
  from: number,
  die: number,
): LegalMove | null {
  if (from === HOME) return null; // R45 : immobilisé définitivement
  if (state.options.escalierAuChiffre) return staircaseMove(state, seat, pawn, from, die);
  const target = from + die;
  if (target > HOME && !state.options.rebond) return null; // R66
  const bounced = target > HOME;
  const to = bounced ? 2 * HOME - target : target;
  const path = pathOf(from, die);
  if (!canTraverse(state, seat, pawn, path)) return null;

  const occupants = othersAt(state, seat, pawn, to);
  let captures: PawnRef | null = null;
  if (bounced) {
    // Le recul ne capture pas : toute case occupée rend le coup illégal (R106).
    if (occupants.length > 0) return null;
  } else if (to >= LADDER_START) {
    if (occupants.length > 0) return null; // R53, une marche par cheval
  } else {
    if (isForeignSanctuary(state, seat, to)) return null; // R133, même case vide (D8)
    const allies = occupants.filter((ref) => ref.seat === seat).length;
    const foes = occupants.filter((ref) => ref.seat !== seat);
    if (allies >= (state.options.barrage ? 2 : 1)) return null; // R52, R120
    if (foes.length >= 2) return null; // R121
    captures = foes[0] ?? null;
  }

  return { pawn, kind: 'move', from, to, path, bounced, captures };
}

/**
 * Coup avec l'escalier au chiffre (R138 bis).
 *
 * Sur le circuit, le cheval doit s'arrêter **pile** au pied de l'échelle (la
 * case 55 de sa couleur) : un dé qui l'emmènerait au-delà ne le fait pas
 * bouger. Du pied, il monte d'une marche à la fois, et seulement avec le
 * chiffre de la marche visée : 1 pour la première, 2 pour la deuxième… 6 pour
 * la sixième, puis encore un 6 pour le centre. Le rebond n'a plus d'objet.
 */
function staircaseMove(
  state: GameState,
  seat: number,
  pawn: number,
  from: number,
  die: number,
): LegalMove | null {
  if (from < LAST_TRACK) {
    if (from + die > LAST_TRACK) return null;
    const path = pathOf(from, die);
    if (!canTraverse(state, seat, pawn, path)) return null;
    return trackLanding(state, seat, pawn, from, from + die, path);
  }
  const step = from - LAST_TRACK; // 0 au pied, 1..6 sur les marches
  if (die !== Math.min(step + 1, LADDER)) return null;
  const to = from + 1;
  if (to < HOME && othersAt(state, seat, pawn, to).length > 0) return null; // R53
  return { pawn, kind: 'move', from, to, path: [to], bounced: false, captures: null };
}

/**
 * Arrivée sur une case du circuit : refuge, alliés, adversaires (R52, R120,
 * R121, R133). Partagée par le coup ordinaire et l'escalier au chiffre.
 */
function trackLanding(
  state: GameState,
  seat: number,
  pawn: number,
  from: number,
  to: number,
  path: number[],
): LegalMove | null {
  if (isForeignSanctuary(state, seat, to)) return null; // R133, même case vide (D8)
  const occupants = othersAt(state, seat, pawn, to);
  const allies = occupants.filter((ref) => ref.seat === seat).length;
  const foes = occupants.filter((ref) => ref.seat !== seat);
  if (allies >= (state.options.barrage ? 2 : 1)) return null; // R52, R120
  if (foes.length >= 2) return null; // R121
  return { pawn, kind: 'move', from, to, path, bounced: false, captures: foes[0] ?? null };
}

/**
 * Sur un 6, un barrage doit bouger dès qu'il le peut (R122). La contrainte ne
 * s'applique qu'à défaut d'impossibilité : un barrage figé ne doit pas bloquer
 * le tour de son propre propriétaire.
 */
function applyBarrageDuty(
  state: GameState,
  seat: number,
  die: number,
  moves: LegalMove[],
): LegalMove[] {
  if (!state.options.barrage || die !== 6) return moves;
  const walls = barrageCells(state, seat);
  if (walls.size === 0) return moves;
  const forced = moves.filter((move) => move.kind === 'move' && walls.has(move.from));
  return forced.length > 0 ? forced : moves;
}

/**
 * Coups légaux du siège pour la valeur de dé donnée.
 * Un cheval y figure au plus une fois : un cheval et un dé déterminent une
 * seule destination (R147).
 */
export function legalMoves(state: GameState, seat: number, die: number): LegalMove[] {
  if (!Number.isInteger(die) || die < 1 || die > 6) {
    throw new RangeError(`Valeur de dé invalide : ${String(die)}`);
  }
  const pawns = pawnsOf(state, seat);
  if (state.status === 'finished') return [];
  const moves: LegalMove[] = [];
  for (let pawn = 0; pawn < pawns.length; pawn += 1) {
    const from = elementAt(pawns, pawn, 'cheval');
    const move =
      from === STABLE
        ? exitMove(state, seat, pawn, die)
        : advanceMove(state, seat, pawn, from, die);
    if (move) moves.push(move);
  }
  return applyBarrageDuty(state, seat, die, moves);
}

/**
 * Regroupe les coups légaux dont l'issue est rigoureusement identique.
 *
 * Quand tous les chevaux d'un siège sont à l'écurie, un 6 ouvre un coup par
 * cheval (R147) : quatre boutons, une seule vraie décision, puisque rien ne
 * distingue les chevaux tant qu'ils n'ont pas quitté l'écurie. Cette fonction
 * ne change pas `legalMoves` — elle aplatit, pour l'affichage et l'autoplay,
 * les coups qui partagent `kind`, `from`, `to`, `bounced` et la victime
 * éventuelle. Un dédoublonnage manqué n'est pas un bug (au pire, un choix qui
 * ne change rien) ; un dédoublonnage en trop en serait un — d'où `captures`
 * dans la clé, qui distingue deux chevaux qui, eux, ne mangent pas la même
 * victime.
 */
export function dedupeEquivalentMoves(moves: readonly LegalMove[]): LegalMove[] {
  const seen = new Set<string>();
  const result: LegalMove[] = [];
  for (const move of moves) {
    const captureKey =
      move.captures === null ? 'none' : `${String(move.captures.seat)}:${String(move.captures.pawn)}`;
    const key = [move.kind, move.from, move.to, move.bounced, captureKey].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(move);
  }
  return result;
}
