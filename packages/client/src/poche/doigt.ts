/**
 * Le doigt sur le plateau : quel cheval vise-t-on ?
 *
 * Une case mesure vingt-six pixels au téléphone, un pouce quarante-quatre : on
 * ne demande donc pas de viser juste. Tout le plateau écoute, et le doigt
 * désigne le cheval jouable — ou l'arrivée — le plus proche.
 */

import { CELL, positionXY, type LegalMove, type Point } from '@lutom/engine';

import { tourner } from '../grenier/peinture.js';

/** Au-delà, le doigt ne visait rien : on ne joue pas à sa place. */
export const PORTEE = CELL * 2.1;

export function chevalVise(
  moves: readonly LegalMove[],
  quadrant: number,
  rotation: number,
  doigt: Point,
  portee = PORTEE,
): number | null {
  let meilleur: { pawn: number; d: number } | null = null;
  for (const move of moves) {
    const pied = tourner(positionXY(quadrant, move.from, move.pawn), rotation);
    const but = tourner(positionXY(quadrant, move.to, move.pawn), rotation);
    // Le cheval est debout : on le touche au corps, au-dessus de son pied.
    const corps = { x: pied.x, y: pied.y - CELL * 0.45 };
    for (const point of [corps, but]) {
      const d = Math.hypot(point.x - doigt.x, point.y - doigt.y);
      if (d <= portee && (meilleur === null || d < meilleur.d)) meilleur = { pawn: move.pawn, d };
    }
  }
  return meilleur?.pawn ?? null;
}
