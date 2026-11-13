import { describe, expect, it } from 'vitest';

import {
  boardIndex,
  caseXY,
  CELL,
  centerXY,
  exitCell,
  GRID,
  HOME,
  LADDER,
  ladderXY,
  LAST_TRACK,
  QUARTER,
  quadrantsFor,
  stableXY,
  STABLE_SLOTS,
  TRACK,
} from './board.js';

const ALL_CASES = Array.from({ length: TRACK }, (_, index) => index);

describe('constantes', () => {
  it('R1, R2, R4 — 56 cases, 14 par quart, 6 marches', () => {
    expect(TRACK).toBe(56);
    expect(QUARTER).toBe(14);
    expect(TRACK / QUARTER).toBe(4);
    expect(LADDER).toBe(6);
    expect(HOME).toBe(62);
    expect(LAST_TRACK + LADDER + 1).toBe(HOME);
  });
});

describe('quadrants', () => {
  it('R13 — attribution des quadrants à 2, 3 et 4 joueurs', () => {
    expect(quadrantsFor(2)).toEqual([0, 2]);
    expect(quadrantsFor(3)).toEqual([0, 1, 2]);
    expect(quadrantsFor(4)).toEqual([0, 1, 2, 3]);
  });

  it('R14 — tout autre nombre de joueurs est refusé', () => {
    expect(() => quadrantsFor(1)).toThrow(RangeError);
    expect(() => quadrantsFor(5)).toThrow(RangeError);
  });

  it('R3 — la case de sortie du quadrant q est la case 14 q', () => {
    expect([0, 1, 2, 3].map(exitCell)).toEqual([0, 14, 28, 42]);
  });
});

describe('boardIndex', () => {
  it('R8 — projection modulo 56 dans le repère de la couleur', () => {
    expect(boardIndex(0, 0)).toBe(0);
    expect(boardIndex(0, 55)).toBe(55);
    expect(boardIndex(1, 0)).toBe(14);
    expect(boardIndex(1, 55)).toBe(13);
    expect(boardIndex(3, 20)).toBe(6);
  });

  it('R8 — boardIndex n’est pas défini hors du circuit', () => {
    expect(() => boardIndex(0, -1)).toThrow(RangeError);
    expect(() => boardIndex(0, 56)).toThrow(RangeError);
    expect(() => boardIndex(0, HOME)).toThrow(RangeError);
    expect(() => boardIndex(4, 0)).toThrow(RangeError);
  });

  it('R8 — chaque couleur parcourt les 56 cases, chacune une fois', () => {
    for (const quadrant of [0, 1, 2, 3]) {
      const cells = ALL_CASES.map((position) => boardIndex(quadrant, position));
      expect(new Set(cells).size).toBe(TRACK);
    }
  });

  it('R9 — deux couleurs se rencontrent sur un même boardIndex', () => {
    // Le vert (quadrant 2) en 0 occupe la case que le rouge atteint en 28.
    expect(boardIndex(2, 0)).toBe(boardIndex(0, 28));
    expect(boardIndex(1, 0)).toBe(boardIndex(0, 14));
    expect(boardIndex(1, 0)).not.toBe(boardIndex(0, 15));
  });
});

describe('caseXY', () => {
  it('reste dans la viewBox et donne 56 points distincts', () => {
    const seen = new Set<string>();
    for (const index of ALL_CASES) {
      const { x, y } = caseXY(index);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
      seen.add(`${x.toFixed(4)}:${y.toFixed(4)}`);
    }
    expect(seen.size).toBe(TRACK);
  });

  it('enchaîne des cases contiguës, y compris au bouclage', () => {
    for (const index of ALL_CASES) {
      const a = caseXY(index);
      const b = caseXY((index + 1) % TRACK);
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      expect(distance).toBeCloseTo(CELL, 6);
    }
  });

  it('R2 — un quart de circuit est un quart de tour du plateau', () => {
    for (const index of ALL_CASES) {
      const point = caseXY(index);
      const rotated = caseXY((index + QUARTER) % TRACK);
      // Rotation d'un quart de tour autour du centre de la viewBox.
      expect(rotated.x).toBeCloseTo(100 - point.y, 6);
      expect(rotated.y).toBeCloseTo(point.x, 6);
    }
  });

  it('les cases de sortie occupent les quatre côtés', () => {
    expect(caseXY(0).y).toBeCloseTo(CELL / 2, 6);
    expect(caseXY(14).x).toBeCloseTo(100 - CELL / 2, 6);
    expect(caseXY(28).y).toBeCloseTo(100 - CELL / 2, 6);
    expect(caseXY(42).x).toBeCloseTo(CELL / 2, 6);
  });

  it('refuse un index hors du circuit', () => {
    expect(() => caseXY(-1)).toThrow(RangeError);
    expect(() => caseXY(TRACK)).toThrow(RangeError);
    expect(() => caseXY(1.5)).toThrow(RangeError);
  });
});

describe('échelles et centre', () => {
  it('R4, R5 — six marches alignées entre le circuit et le centre', () => {
    const center = centerXY();
    expect(center.x).toBeCloseTo(50, 6);
    expect(center.y).toBeCloseTo(50, 6);
    for (const quadrant of [0, 1, 2, 3]) {
      const mouth = caseXY(boardIndex(quadrant, LAST_TRACK));
      let previous = mouth;
      for (let step = 1; step <= LADDER; step += 1) {
        const current = ladderXY(quadrant, step);
        expect(Math.hypot(current.x - previous.x, current.y - previous.y)).toBeCloseTo(CELL, 6);
        previous = current;
      }
      // La sixième marche est la voisine immédiate du centre.
      expect(Math.hypot(center.x - previous.x, center.y - previous.y)).toBeCloseTo(CELL, 6);
    }
  });

  it('R10 — les quatre échelles ne se croisent jamais', () => {
    const seen = new Set<string>();
    for (const quadrant of [0, 1, 2, 3]) {
      for (let step = 1; step <= LADDER; step += 1) {
        const { x, y } = ladderXY(quadrant, step);
        seen.add(`${x.toFixed(4)}:${y.toFixed(4)}`);
      }
    }
    expect(seen.size).toBe(4 * LADDER);
  });

  it('R6 — quatre places d’écurie par couleur, hors circuit', () => {
    const track = new Set(ALL_CASES.map((index) => {
      const { x, y } = caseXY(index);
      return `${x.toFixed(4)}:${y.toFixed(4)}`;
    }));
    const seen = new Set<string>();
    for (const quadrant of [0, 1, 2, 3]) {
      for (let slot = 0; slot < STABLE_SLOTS; slot += 1) {
        const { x, y } = stableXY(quadrant, slot);
        const key = `${x.toFixed(4)}:${y.toFixed(4)}`;
        expect(track.has(key)).toBe(false);
        seen.add(key);
      }
    }
    expect(seen.size).toBe(4 * STABLE_SLOTS);
    expect(() => stableXY(0, STABLE_SLOTS)).toThrow(RangeError);
    expect(() => ladderXY(0, LADDER + 1)).toThrow(RangeError);
  });

  it('la croix : chaque case du circuit est dans un bras de trois cases de large', () => {
    const inArm = (value: number) => value > 6 * CELL && value < 9 * CELL;
    for (const index of ALL_CASES) {
      const { x, y } = caseXY(index);
      expect(inArm(x) || inArm(y)).toBe(true);
    }
    // Les écuries sont dans les coins, hors des bras.
    for (const quadrant of [0, 1, 2, 3]) {
      for (let slot = 0; slot < STABLE_SLOTS; slot += 1) {
        const { x, y } = stableXY(quadrant, slot);
        expect(inArm(x) || inArm(y)).toBe(false);
      }
    }
    expect(GRID).toBe(15);
  });
});
