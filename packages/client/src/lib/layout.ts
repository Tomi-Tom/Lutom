/**
 * Mise en place à l'écran : orientation du plateau, côté de chaque camp,
 * cohabitation de plusieurs chevaux sur une même case.
 *
 * Aucune coordonnée n'est inventée ici : `board.ts` du moteur en est la seule
 * source, et ce fichier ne fait que *tourner* et *décaler* ce qu'il fournit.
 * C'est volontaire — deux géométries concurrentes finiraient par diverger, et
 * le jour où elles divergent, le cheval se pose à côté de sa case.
 */

import {
  boardIndex,
  CELL,
  HOME,
  isOnLadder,
  positionXY,
  QUADRANT_COUNT,
  STABLE,
  STABLE_SLOTS,
  stableXY,
  type Point,
} from '@lutom/engine';
import { useEffect, useState } from 'react';

export type Side = 'top' | 'right' | 'bottom' | 'left';

/** Côtés dans le sens horaire : une rotation de +90° avance d'un cran. */
const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];

/**
 * Côté où chaque quadrant débouche naturellement, avant toute rotation.
 *
 * Ce n'est pas un choix : il se lit dans `board.ts`. L'échelle du quadrant 0
 * descend depuis le milieu du bord haut, celle du 1 vient de la droite, du 2
 * du bas, du 3 de la gauche. Le quadrant 2 est donc celui qui est déjà « en
 * bas », et c'est sur lui qu'on amène le joueur local.
 */
const BOTTOM_QUADRANT = 2;

/**
 * Rotation à appliquer au plateau entier, en degrés, pour que le joueur local
 * soit toujours en bas.
 *
 * Une seule rotation SVG, jamais un recalcul de cases : les positions restent
 * celles du moteur, seul le repère de l'écran change. Le résultat est ramené
 * dans `]-180°, 180°]` pour que la compensation appliquée aux pions et aux
 * étiquettes reste un angle court.
 */
export function boardRotation(localQuadrant: number): number {
  const quarter = normalizeQuarter(BOTTOM_QUADRANT - localQuadrant);
  return quarter > 2 ? (quarter - QUADRANT_COUNT) * 90 : quarter * 90;
}

/** Côté de l'écran où se trouve un quadrant une fois le plateau tourné. */
export function seatSide(quadrant: number, localQuadrant: number): Side {
  const index = normalizeQuarter(quadrant + BOTTOM_QUADRANT - localQuadrant);
  return SIDES[index] ?? 'bottom';
}

function normalizeQuarter(value: number): number {
  return ((value % QUADRANT_COUNT) + QUADRANT_COUNT) % QUADRANT_COUNT;
}

/** Rayon d'un cheval, en unités de viewBox. Un peu moins d'un tiers de case. */
export const PAWN_RADIUS = CELL * 0.32;

/**
 * Décalage d'un cheval parmi ceux qui partagent sa case.
 *
 * Le barrage (R119) met deux chevaux d'une couleur sur la même case, et le
 * centre finit par tous les accueillir : empilés au même point, ils n'en
 * feraient qu'un et le joueur croirait en avoir perdu un.
 */
export function stackOffset(rank: number, total: number, radius = PAWN_RADIUS): Point {
  if (total <= 1) return { x: 0, y: 0 };
  if (total === 2) {
    const shift = radius * 0.62;
    return { x: 0, y: rank === 0 ? -shift : shift };
  }
  const ring = radius * (total > 4 ? 1.05 : 0.78);
  const angle = (2 * Math.PI * rank) / total - Math.PI / 2;
  return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring };
}

/**
 * Clé de regroupement d'une position affichée.
 *
 * Deux chevaux ne se superposent que s'ils occupent réellement le même point :
 * l'écurie a une place par cheval, l'échelle est privée à la couleur, le
 * circuit est commun à tous, et le centre est commun à toute la table.
 */
export function occupancyKey(quadrant: number, position: number, slot: number): string {
  if (position === STABLE) return `s${String(quadrant)}:${String(slot)}`;
  // Le centre est commun, mais chaque couleur y a son quartier : on regroupe
  // par camp, sinon seize chevaux se disputeraient le même point.
  if (position === HOME) return `home${String(quadrant)}`;
  if (isOnLadder(position)) return `l${String(quadrant)}:${String(position)}`;
  return `t${String(boardIndex(quadrant, position))}`;
}

/**
 * Direction du quartier d'une couleur au centre, depuis le milieu du plateau.
 *
 * C'est l'inverse du sens de son échelle : un cheval rentré se range du côté
 * d'où il est arrivé, comme sur un vrai plateau où les chevaux s'empilent
 * devant leur propre montée.
 */
const HOME_DIRECTION: readonly Point[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

/**
 * Rangement d'un cheval rentré, en deux rangs de deux dans son quartier.
 *
 * Les chevaux rentrés sont dessinés plus petits (`HOME_SCALE`) : ils ne jouent
 * plus, et il faut faire tenir jusqu'à quatre couleurs au même endroit.
 */
export const HOME_SCALE = 0.55;

function homeOffset(quadrant: number, rank: number, total: number): Point {
  const forward = HOME_DIRECTION[quadrant] ?? { x: 0, y: -1 };
  const across = { x: -forward.y, y: forward.x };
  if (total <= 1) return { x: forward.x * CELL * 0.3, y: forward.y * CELL * 0.3 };
  const depth = CELL * (rank < 2 ? 0.46 : 0.08);
  const lateral = CELL * 0.21 * (rank % 2 === 0 ? -1 : 1);
  return {
    x: forward.x * depth + across.x * lateral,
    y: forward.y * depth + across.y * lateral,
  };
}

/**
 * Point d'affichage d'un cheval, décalage d'empilement compris.
 *
 * Renvoie `null` plutôt que de laisser le moteur lever : l'affichage traîne
 * derrière le serveur par construction, et une position aberrante doit faire
 * disparaître un pion, pas l'écran entier.
 */
export function pawnPoint(
  quadrant: number,
  position: number,
  slot: number,
  rank = 0,
  total = 1,
): Point | null {
  if (!Number.isInteger(position) || position < STABLE || position > HOME) return null;
  if (position === STABLE && (slot < 0 || slot >= STABLE_SLOTS)) return null;
  const base = positionXY(quadrant, position, slot);
  const offset = position === HOME ? homeOffset(quadrant, rank, total) : stackOffset(rank, total);
  return { x: base.x + offset.x, y: base.y + offset.y };
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Enclos d'écurie : le rectangle de feutrine qui contient les quatre places. */
export function stablePen(quadrant: number, pad = CELL * 0.66): Rect {
  const points = Array.from({ length: STABLE_SLOTS }, (_, slot) => stableXY(quadrant, slot));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs) - pad;
  const top = Math.min(...ys) - pad;
  return {
    x: left,
    y: top,
    width: Math.max(...xs) + pad - left,
    height: Math.max(...ys) + pad - top,
  };
}

/**
 * Avancement d'un camp, entre 0 et 1.
 *
 * On compte le chemin parcouru par chaque cheval depuis l'écurie (`-1`) jusqu'au
 * centre (`62`), pas le nombre de chevaux rentrés : c'est la seule mesure qui
 * bouge à chaque tour, donc la seule qui donne envie de la regarder.
 */
export function progressRatio(positions: readonly number[]): number {
  if (positions.length === 0) return 0;
  const span = HOME - STABLE;
  const done = positions.reduce((total, position) => total + (position - STABLE), 0);
  return Math.min(1, Math.max(0, done / (positions.length * span)));
}

/**
 * Côté du plus grand carré tenant dans un conteneur, marges déduites.
 *
 * Le plateau est carré et les panneaux l'entourent : laisser le navigateur
 * résoudre ça tout seul (`aspect-ratio` dans une colonne `auto`) crée une
 * dépendance circulaire entre la largeur de la colonne et la hauteur de la
 * ligne, que les moteurs tranchent en donnant beaucoup trop peu. On mesure.
 */
export function useSquareArea(insetX: number, insetY: number) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (node === null) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) return;
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  // Un plancher, pour qu'un conteneur pas encore mesuré n'affiche pas un
  // plateau de zéro pixel le temps d'une image.
  const side = Math.max(200, Math.min(box.width - insetX, box.height - insetY));
  return { ref: setNode, side };
}

export interface Viewport {
  /** Vrai quand il n'y a plus la place d'entourer le plateau de panneaux. */
  compact: boolean;
  width: number;
  height: number;
}

function readViewport(): Viewport {
  if (typeof window === 'undefined') return { compact: false, width: 1280, height: 800 };
  const { innerWidth: width, innerHeight: height } = window;
  return { compact: width < 900 || height < 620, width, height };
}

/**
 * Taille de la fenêtre, pour choisir entre panneaux autour du plateau et
 * bandeau au-dessus. Le plateau, lui, se met à l'échelle tout seul : son SVG
 * est en `viewBox` carrée et se contente de la place qu'on lui laisse.
 */
export function useViewport(): Viewport {
  const [viewport, setViewport] = useState<Viewport>(readViewport);
  useEffect(() => {
    const onResize = () => setViewport(readViewport());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  return viewport;
}
