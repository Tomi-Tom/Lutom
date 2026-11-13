/**
 * Géométrie du plateau. Pure, sans état, sans dépendance au reste du moteur.
 *
 * Le plateau est **en croix**, comme celui de la boîte : quatre bras de trois
 * cases de large sur une grille 15×15, les écuries dans les quatre coins. Le
 * circuit fait le tour de la croix — 14 cases par quart (7 qui descendent le
 * bras, 6 qui longent le bras voisin, 1 au bout), les coins du carré central
 * compris — soit 56 cases. Chaque échelle occupe la file du milieu d'un bras :
 * 6 marches puis le centre commun. Les trois nombres imposés (56, 14, 6)
 * tombent juste sans case orpheline.
 *
 * Seules les projections (`caseXY`, `ladderXY`, `stableXY`) dépendent de cette
 * forme : les règles ne voient que des index.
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

/** Côté de la grille logique qui porte la croix. */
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
 * Premier quart du circuit, en (colonne, ligne) de grille, avant rotation.
 *
 * Il part de la case de sortie du quadrant 0, juste à droite du débouché de
 * son échelle en haut du bras nord, descend le bras jusqu'au coin du carré
 * central, longe le bras est et finit au bout de ce bras, sur la case où
 * débouche l'échelle du quadrant 1.
 */
const FIRST_QUARTER: readonly (readonly [number, number])[] = [
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 6],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
];

/** Quart de tour horaire d'une case de grille autour du centre. */
function quarterTurn([column, row]: readonly [number, number], turns: number): [number, number] {
  let c = column;
  let r = row;
  for (let k = 0; k < turns; k += 1) [c, r] = [GRID - 1 - r, c];
  return [c, r];
}

/** Les 56 cases du circuit, dans l'ordre : chaque quart est le premier, tourné. */
const TRACK_CELLS: readonly (readonly [number, number])[] = Array.from({ length: TRACK }, (_, index) =>
  quarterTurn(elementAt(FIRST_QUARTER, index % QUARTER, 'case'), Math.floor(index / QUARTER)),
);

/**
 * Coordonnées de la case `index` du circuit, dans une viewBox carrée 0..100.
 *
 * Les quatre cases de sortie (0, 14, 28, 42) sont au bout des bras, juste
 * après le débouché de l'échelle du quadrant : un cheval quitte donc le
 * circuit exactement là où son échelle commence, sans case de raccord.
 */
export function caseXY(index: number): Point {
  assertBoardIndex(index);
  const [column, row] = elementAt(TRACK_CELLS, index, 'case');
  return cellCenter(column, row);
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

/**
 * Centre de l'écurie de chaque quadrant, en unités de grille : le milieu du
 * carré de 6×6 cases laissé libre par la croix, dans le coin qui suit la sortie.
 */
const STABLE_CENTER: readonly Point[] = [
  { x: 12, y: 3 },
  { x: 12, y: 12 },
  { x: 3, y: 12 },
  { x: 3, y: 3 },
];

/** Écart d'une place d'écurie au centre de l'écurie, en cases. */
const STABLE_SPREAD = 1.2;

/** Coordonnées de la place `slot` (0..3) de l'écurie d'un quadrant. */
export function stableXY(quadrant: number, slot: number): Point {
  if (!Number.isInteger(slot) || slot < 0 || slot >= STABLE_SLOTS) {
    throw new RangeError(`Place d'écurie invalide : ${String(slot)}`);
  }
  const center = elementAt(STABLE_CENTER, quadrant, 'quadrant');
  const dx = slot % 2 === 0 ? -STABLE_SPREAD : STABLE_SPREAD;
  const dy = slot < 2 ? -STABLE_SPREAD : STABLE_SPREAD;
  return { x: (center.x + dx) * CELL, y: (center.y + dy) * CELL };
}

/** Centre de l'écurie d'un quadrant, en unités de viewBox. */
export function stableCenterXY(quadrant: number): Point {
  const center = elementAt(STABLE_CENTER, quadrant, 'quadrant');
  return { x: center.x * CELL, y: center.y * CELL };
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
