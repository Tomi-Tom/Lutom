import { describe, expect, it } from 'vitest';

import { centerXY, HOME, QUADRANT_COUNT, STABLE, STABLE_SLOTS, stableXY } from '@lutom/engine';

import {
  boardRotation,
  occupancyKey,
  pawnPoint,
  progressRatio,
  seatSide,
  stablePen,
  stackOffset,
} from './layout.js';

const QUADRANTS = [0, 1, 2, 3];

/** Rotation d'un point autour du centre du plateau, comme le fait le SVG. */
function rotate(point: { x: number; y: number }, degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const dx = point.x - 50;
  const dy = point.y - 50;
  return {
    x: 50 + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: 50 + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

describe('orientation du plateau', () => {
  it('amène toujours l’écurie du joueur local dans la moitié basse', () => {
    for (const quadrant of QUADRANTS) {
      const rotation = boardRotation(quadrant);
      const stable = rotate(stableXY(quadrant, 0), rotation);
      expect(stable.y).toBeGreaterThan(50);
    }
  });

  it('fait descendre l’échelle locale vers le centre depuis le bas', () => {
    for (const quadrant of QUADRANTS) {
      const rotation = boardRotation(quadrant);
      const first = rotate(pawnPointOrThrow(quadrant, 56), rotation);
      const last = rotate(pawnPointOrThrow(quadrant, 61), rotation);
      // La première marche est plus bas que la dernière : on monte vers le centre.
      expect(first.y).toBeGreaterThan(last.y);
      expect(Math.abs(first.x - 50)).toBeLessThan(0.001);
    }
  });

  it('n’applique aucune rotation au quadrant déjà en bas, et reste un quart de tour', () => {
    expect(boardRotation(2)).toBe(0);
    for (const quadrant of QUADRANTS) {
      expect(Math.abs(boardRotation(quadrant) % 90)).toBe(0);
      expect(Math.abs(boardRotation(quadrant))).toBeLessThanOrEqual(180);
    }
  });
});

describe('côté d’un camp à l’écran', () => {
  it('place le joueur local en bas, quel que soit son quadrant', () => {
    for (const quadrant of QUADRANTS) {
      expect(seatSide(quadrant, quadrant)).toBe('bottom');
    }
  });

  it('conserve l’ordre horaire des adversaires', () => {
    expect(seatSide(3, 2)).toBe('left');
    expect(seatSide(0, 2)).toBe('top');
    expect(seatSide(1, 2)).toBe('right');
    // Vu du quadrant 1, le voisin suivant dans le sens horaire est à gauche.
    expect(seatSide(2, 1)).toBe('left');
    expect(seatSide(3, 1)).toBe('top');
    expect(seatSide(0, 1)).toBe('right');
  });

  it('donne quatre côtés distincts aux quatre quadrants', () => {
    for (const local of QUADRANTS) {
      const sides = new Set(QUADRANTS.map((quadrant) => seatSide(quadrant, local)));
      expect(sides.size).toBe(QUADRANT_COUNT);
    }
  });
});

describe('empilement sur une même case', () => {
  it('ne décale rien quand le cheval est seul', () => {
    expect(stackOffset(0, 1)).toEqual({ x: 0, y: 0 });
  });

  it('reste centré sur la case : les décalages s’annulent', () => {
    for (const total of [2, 3, 4, 8]) {
      const sum = Array.from({ length: total }, (_, rank) => stackOffset(rank, total)).reduce(
        (acc, offset) => ({ x: acc.x + offset.x, y: acc.y + offset.y }),
        { x: 0, y: 0 },
      );
      expect(Math.abs(sum.x)).toBeLessThan(0.0001);
      expect(Math.abs(sum.y)).toBeLessThan(0.0001);
    }
  });

  it('sépare réellement deux chevaux d’un même barrage', () => {
    const [first, second] = [stackOffset(0, 2), stackOffset(1, 2)];
    expect(Math.abs(first.y - second.y)).toBeGreaterThan(0);
  });
});

describe('regroupement des positions', () => {
  it('donne la même clé à deux couleurs posées sur la même case du circuit', () => {
    // La case de sortie du quadrant 1 est à 14 crans de celle du quadrant 0.
    expect(occupancyKey(0, 14, 0)).toBe(occupancyKey(1, 0, 0));
  });

  it('sépare les échelles, qui sont privées à chaque couleur', () => {
    expect(occupancyKey(0, 58, 0)).not.toBe(occupancyKey(1, 58, 0));
  });

  it('donne à chaque couleur son quartier au centre, et à chaque cheval sa place d’écurie', () => {
    expect(occupancyKey(0, HOME, 0)).toBe(occupancyKey(0, HOME, 1));
    expect(occupancyKey(0, HOME, 0)).not.toBe(occupancyKey(3, HOME, 0));
    expect(occupancyKey(0, STABLE, 0)).not.toBe(occupancyKey(0, STABLE, 1));
  });
});

describe('point d’un cheval', () => {
  it('suit le moteur sans décalage tant que le cheval est seul sur sa case', () => {
    expect(pawnPoint(1, STABLE, 3)).toEqual(stableXY(1, 3));
    expect(pawnPoint(1, 12, 0)).toEqual(pawnPoint(1, 12, 0, 0, 1));
  });

  it('range les chevaux rentrés dans le quartier de leur couleur, sans les superposer', () => {
    const center = centerXY();
    for (const quadrant of QUADRANTS) {
      const points = Array.from({ length: 4 }, (_, rank) =>
        pointOrThrow(pawnPoint(quadrant, HOME, rank, rank, 4)),
      );
      const keys = new Set(points.map((point) => `${String(point.x)},${String(point.y)}`));
      expect(keys.size).toBe(4);
      for (const point of points) {
        expect(Math.hypot(point.x - center.x, point.y - center.y)).toBeLessThan(5);
      }
    }
    // Deux couleurs rentrées ne se marchent pas dessus : les quartiers diffèrent.
    expect(pawnPoint(0, HOME, 0, 0, 4)).not.toEqual(pawnPoint(2, HOME, 0, 0, 4));
  });

  it('refuse une position aberrante plutôt que de lever', () => {
    expect(pawnPoint(0, HOME + 1, 0)).toBeNull();
    expect(pawnPoint(0, STABLE - 1, 0)).toBeNull();
    expect(pawnPoint(0, STABLE, STABLE_SLOTS)).toBeNull();
  });
});

describe('enclos d’écurie', () => {
  it('contient les quatre places de son quadrant', () => {
    for (const quadrant of QUADRANTS) {
      const pen = stablePen(quadrant);
      for (let slot = 0; slot < STABLE_SLOTS; slot += 1) {
        const point = stableXY(quadrant, slot);
        expect(point.x).toBeGreaterThan(pen.x);
        expect(point.x).toBeLessThan(pen.x + pen.width);
        expect(point.y).toBeGreaterThan(pen.y);
        expect(point.y).toBeLessThan(pen.y + pen.height);
      }
    }
  });

  it('est carré : les écuries se ressemblent d’un camp à l’autre', () => {
    const pen = stablePen(0);
    expect(pen.width).toBeCloseTo(pen.height, 6);
  });
});

describe('avancement d’un camp', () => {
  it('vaut zéro à l’écurie et un au centre', () => {
    expect(progressRatio([STABLE, STABLE, STABLE, STABLE])).toBe(0);
    expect(progressRatio([HOME, HOME, HOME, HOME])).toBe(1);
  });

  it('croît quand un cheval avance', () => {
    expect(progressRatio([0, STABLE])).toBeGreaterThan(progressRatio([STABLE, STABLE]));
    expect(progressRatio([HOME, STABLE])).toBeGreaterThan(progressRatio([30, STABLE]));
  });

  it('ne divise pas par zéro sur une table sans chevaux', () => {
    expect(progressRatio([])).toBe(0);
  });
});

function pawnPointOrThrow(quadrant: number, position: number) {
  return pointOrThrow(pawnPoint(quadrant, position, 0));
}

function pointOrThrow(point: { x: number; y: number } | null) {
  if (point === null) throw new Error('position inattendue');
  return point;
}
