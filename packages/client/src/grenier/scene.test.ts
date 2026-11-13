/**
 * La géométrie de la scène : la même rotation pour le carton peint et les
 * marques, la même projection pour le plan incliné et les chevaux debout.
 */
import { describe, expect, it } from 'vitest';

import { caseXY, stableCenterXY, TRACK } from '@lutom/engine';

import { boardRotation } from '../lib/layout.js';
import { coinDe } from '../screens/Table.js';
import { tourner } from './peinture.js';
import { projeter, rayon } from './scene.js';

describe('tourner', () => {
  it('quatre quarts de tour ramènent au point de départ', () => {
    const p = caseXY(5);
    let q = p;
    for (let k = 0; k < 4; k += 1) q = tourner(q, 90);
    expect(q.x).toBeCloseTo(p.x, 9);
    expect(q.y).toBeCloseTo(p.y, 9);
  });

  it('tourne comme le groupe SVG du plateau : un quart de circuit par quart de tour', () => {
    for (let i = 0; i < TRACK; i += 1) {
      const r = tourner(caseXY(i), 90);
      const suivant = caseXY((i + 14) % TRACK);
      expect(r.x).toBeCloseTo(suivant.x, 6);
      expect(r.y).toBeCloseTo(suivant.y, 6);
    }
  });

  it('amène l’écurie du joueur local en bas à gauche, quel que soit son camp', () => {
    for (const q of [0, 1, 2, 3]) {
      const e = tourner(stableCenterXY(q), boardRotation(q));
      expect(e.x).toBeLessThan(50);
      expect(e.y).toBeGreaterThan(50);
    }
  });
});

describe('projeter', () => {
  it('laisse le centre du plateau en place', () => {
    const c = projeter(50, 50);
    expect(c.x).toBeCloseTo(50, 9);
    expect(c.y).toBeCloseTo(50, 9);
    expect(c.s).toBeCloseTo(1, 9);
  });

  it('rapproche le bas du plateau et éloigne le haut', () => {
    expect(projeter(50, 95).s).toBeGreaterThan(1);
    expect(projeter(50, 5).s).toBeLessThan(1);
  });

  it('élève un point au-dessus du carton vers le haut de l’écran', () => {
    expect(projeter(50, 50, 5).y).toBeLessThan(projeter(50, 50, 0).y);
  });
});

describe('coinDe', () => {
  it('range les fiches dans le sens des écuries, la sienne en bas à gauche', () => {
    expect(coinDe(2, 2)).toBe('bas-gauche');
    expect(coinDe(3, 2)).toBe('haut-gauche');
    expect(coinDe(0, 2)).toBe('haut-droite');
    expect(coinDe(1, 2)).toBe('bas-droite');
  });

  it('suit l’écurie vue à l’écran, comme le plateau tourné', () => {
    for (const local of [0, 1, 2, 3]) {
      for (const q of [0, 1, 2, 3]) {
        const e = tourner(stableCenterXY(q), boardRotation(local));
        const attendu = `${e.y < 50 ? 'haut' : 'bas'}-${e.x < 50 ? 'gauche' : 'droite'}`;
        expect(coinDe(q, local)).toBe(attendu);
      }
    }
  });
});

describe('le rayon de la lucarne', () => {
  it('éclaire le milieu du rayon et laisse les bords dans le jour de pluie', () => {
    expect(rayon(0.46, 0.55)).toBeGreaterThan(0.5);
    expect(rayon(0.05, 0.05)).toBeLessThan(0.05);
  });
});
