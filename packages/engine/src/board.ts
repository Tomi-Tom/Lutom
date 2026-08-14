/**
 * Géométrie du plateau. Pure, sans état, sans dépendance au reste du moteur.
 *
 * Le circuit est le pourtour d'une grille 15×15 : `4 × 15 − 4 = 56` cases, soit
 * exactement 14 par quart, et les quatre échelles occupent les médianes de la
 * grille — 6 marches puis le centre commun. C'est la seule construction qui
 * fasse tomber juste les trois nombres imposés (56, 14, 6) sans case orpheline,
 * et tout le rendu SVG du client en découle.
 */

import { elementAt } from './types.js';

/** Cases du circuit commun (R1). */
export const TRACK = 56;
/** Cases par quart de circuit (R2). */
export const QUARTER = 14;
/** Marches d'une échelle (R4). */
export const LADDER = 6;
/** Position du centre, l'arrivée (R7). */
export const HOME = 62;
/** Position d'un cheval à l'écurie (R7). */
export const STABLE = -1;
/** Dernière case du circuit dans le repère d'une couleur. */
export const LAST_TRACK = TRACK - 1;
/** Première marche d'échelle dans le repère d'une couleur. */
export const LADDER_START = TRACK;
/** Dernière marche d'échelle dans le repère d'une couleur. */
export const LADDER_END = HOME - 1;
/** Nombre de quadrants géométriques, indépendant du nombre de joueurs. */
export const QUADRANT_COUNT = 4;
/** Places d'écurie par couleur (R6). */
export const STABLE_SLOTS = 4;

/** Côté de la grille logique dont le pourtour porte le circuit. */
export const GRID = 15;
/** Côté d'une case dans la viewBox carrée 0..100. */
export const CELL = 100 / GRID;

/** Coordonnées d'affichage, en unités de viewBox (0..100). */
export interface Point {
  x: number;
  y: number;
}

/**
 * Quadrants attribués aux sièges selon le nombre de joueurs (R13).
 *
 * À deux, on prend des quadrants opposés : c'est la seule répartition qui donne
 * à chacun la même distance jusqu'à l'écurie de l'autre.
 */
export function quadrantsFor(playerCount: number): number[] {
  switch (playerCount) {
    case 2:
      return [0, 2];
    case 3:
      return [0, 1, 2];
    case 4:
      return [0, 1, 2, 3];
    default:
      throw new RangeError(`Nombre de joueurs invalide : ${String(playerCount)}`);
  }
}

/** Vrai si la position est sur le circuit commun, seul cas projetable. */
export function isOnTrack(position: number): boolean {
  return position >= 0 && position <= LAST_TRACK;
}

/** Vrai si la position est une marche d'échelle (centre exclu). */
export function isOnLadder(position: number): boolean {
  return position >= LADDER_START && position <= LADDER_END;
}

/**
 * Projection d'une position de couleur sur le plateau physique (R8).
 *
 * Elle n'a de sens que sur le circuit : l'écurie, l'échelle et le centre sont
 * privés, les y projeter reviendrait à prétendre que deux couleurs peuvent s'y
 * rencontrer.
 */
export function boardIndex(quadrant: number, position: number): number {
  if (!Number.isInteger(quadrant) || quadrant < 0 || quadrant >= QUADRANT_COUNT) {
    throw new RangeError(`Quadrant invalide : ${String(quadrant)}`);
  }
  if (!isOnTrack(position)) {
    throw new RangeError(`Position hors circuit : ${String(position)}`);
  }
  return (QUARTER * quadrant + position) % TRACK;
}

/** Case de sortie du quadrant, en index plateau (R3). */
export function exitCell(quadrant: number): number {
  return boardIndex(quadrant, 0);
}

function assertBoardIndex(index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= TRACK) {
    throw new RangeError(`Case de circuit invalide : ${String(index)}`);
  }
}

/** Centre d'une case de la grille logique, en unités de viewBox. */
function cellCenter(column: number, row: number): Point {
  return { x: (column + 0.5) * CELL, y: (row + 0.5) * CELL };
}

/**
 * Coordonnées de la case `index` du circuit, dans une viewBox carrée 0..100.
 *
 * L'origine est calée pour que les quatre cases de sortie (0, 14, 28, 42)
 * tombent juste après le débouché de l'échelle du quadrant, qui occupe le
 * milieu de chaque côté : un cheval quitte donc le circuit exactement là où
 * son échelle commence, sans case de raccord.
 */
export function caseXY(index: number): Point {
  assertBoardIndex(index);
  // Sens horaire depuis (8,0), voisine immédiate du débouché de l'échelle nord.
  if (index <= 6) return cellCenter(8 + index, 0);
  if (index <= 20) return cellCenter(GRID - 1, index - 6);
  if (index <= 34) return cellCenter(34 - index, GRID - 1);
  if (index <= 48) return cellCenter(0, 48 - index);
  return cellCenter(index - 48, 0);
}

/** Sens de progression d'une échelle, du pourtour vers le centre. */
const LADDER_STEP: readonly Point[] = [
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
  { x: 1, y: 0 },
];

/** Case de la grille où débouche l'échelle du quadrant, sur le pourtour. */
function ladderMouth(quadrant: number): Point {
  // Le cheval bifurque depuis la case 55 de son repère, milieu d'un côté.
  return caseXY(boardIndex(quadrant, LAST_TRACK));
}

/**
 * Coordonnées de la marche `step` (1..6) de l'échelle d'un quadrant.
 * Les échelles convergent vers le centre en formant la croix du plateau.
 */
export function ladderXY(quadrant: number, step: number): Point {
  if (!Number.isInteger(step) || step < 1 || step > LADDER) {
    throw new RangeError(`Marche invalide : ${String(step)}`);
  }
  const mouth = ladderMouth(quadrant);
  const direction = elementAt(LADDER_STEP, quadrant, 'quadrant');
  return { x: mouth.x + direction.x * step * CELL, y: mouth.y + direction.y * step * CELL };
}

/** Centre du plateau, arrivée commune à toutes les couleurs. */
export function centerXY(): Point {
  return cellCenter((GRID - 1) / 2, (GRID - 1) / 2);
}

/** Coins d'écurie, un par quadrant, dans le sens de la marche. */
const STABLE_CORNER: readonly Point[] = [
  { x: 11, y: 2 },
  { x: 11, y: 11 },
  { x: 2, y: 11 },
  { x: 2, y: 2 },
];

/** Coordonnées de la place `slot` (0..3) de l'écurie d'un quadrant. */
export function stableXY(quadrant: number, slot: number): Point {
  if (!Number.isInteger(slot) || slot < 0 || slot >= STABLE_SLOTS) {
    throw new RangeError(`Place d'écurie invalide : ${String(slot)}`);
  }
  const corner = elementAt(STABLE_CORNER, quadrant, 'quadrant');
  return cellCenter(corner.x + (slot % 2), corner.y + Math.floor(slot / 2));
}

/**
 * Coordonnées d'un cheval de quadrant donné, quelle que soit sa position.
 * L'écurie a besoin de la place occupée : le moteur ne la modélise pas, c'est
 * l'index du cheval qui sert de place.
 */
export function positionXY(quadrant: number, position: number, slot: number): Point {
  if (position === STABLE) return stableXY(quadrant, slot);
  if (position === HOME) return centerXY();
  if (isOnLadder(position)) return ladderXY(quadrant, position - LAST_TRACK);
  return caseXY(boardIndex(quadrant, position));
}
