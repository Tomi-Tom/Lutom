/**
 * Ce qui doit être vrai du lancer de dé, sans navigateur ni carte graphique.
 *
 * On ne teste pas « ça bouge joliment » : on teste les deux promesses qui, si
 * elles sont rompues, font mentir le jeu — le dé s'arrête sur la face décidée
 * par le serveur, et la mise en scène tient dans le temps que la file lui
 * accorde. Le reste (voile, halo, ombre) est de la peinture.
 */

import { describe, expect, it } from 'vitest';

import { PACE } from '@lutom/engine';

import { HOLD } from '../anim/tokens.js';
import {
  clampFace,
  facePlacement,
  faceSpin,
  notationFor,
  pickMode,
  readFaceValue,
  stageTiming,
  tossFrom,
  tossTurns,
  MIN_THROW_MS,
  type FaceSpin,
} from './useDiceStage.js';

type Vector = readonly [number, number, number];

const RADIANS = Math.PI / 180;

/** Rotation autour de X, dans la convention de `transform: rotateX()`. */
function rotateX(v: Vector, deg: number): Vector {
  const c = Math.cos(deg * RADIANS);
  const s = Math.sin(deg * RADIANS);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

function rotateY(v: Vector, deg: number): Vector {
  const c = Math.cos(deg * RADIANS);
  const s = Math.sin(deg * RADIANS);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

function rotateZ(v: Vector, deg: number): Vector {
  const c = Math.cos(deg * RADIANS);
  const s = Math.sin(deg * RADIANS);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/**
 * Applique `rotateX(...) rotateY(...) rotateZ(...)` comme le fait CSS.
 *
 * La liste de transformations s'applique de droite à gauche au vecteur : c'est
 * l'ordre exact qu'emploient `.dice-cube` et `.dice-face-*` dans `dice.css`.
 */
function apply(v: Vector, spin: FaceSpin): Vector {
  return rotateX(rotateY(rotateZ(v, spin.z), spin.y), spin.x);
}

/** Vers où pointe la face `value` une fois le cube tourné de `spin`. */
function normalAfter(value: number, spin: FaceSpin): Vector {
  // Chaque face est collée par sa rotation, puis poussée le long de +Z.
  return apply(apply([0, 0, 1], facePlacement(value)), spin);
}

const FACES = [1, 2, 3, 4, 5, 6];

describe('faces du dé', () => {
  it('présente exactement la face demandée, pour les six valeurs', () => {
    for (const value of FACES) {
      const [x, y, z] = normalAfter(value, faceSpin(value));
      // La face demandée regarde le spectateur : sa normale est +Z.
      expect(z).toBeCloseTo(1, 6);
      expect(x).toBeCloseTo(0, 6);
      expect(y).toBeCloseTo(0, 6);
    }
  });

  it('ne présente jamais deux faces à la fois', () => {
    for (const value of FACES) {
      const others = FACES.filter((face) => face !== value);
      for (const other of others) {
        expect(normalAfter(other, faceSpin(value))[2]).toBeLessThan(0.999);
      }
    }
  });

  it('place les faces opposées à sept, comme un dé du commerce', () => {
    for (const [a, b] of [
      [1, 6],
      [3, 4],
      [5, 2],
    ]) {
      const one = apply([0, 0, 1], facePlacement(a ?? 1));
      const other = apply([0, 0, 1], facePlacement(b ?? 1));
      const dot = one[0] * other[0] + one[1] * other[1] + one[2] * other[2];
      expect(dot).toBeCloseTo(-1, 6);
    }
  });

  it('ramène toute valeur aberrante sur une face qui existe', () => {
    expect(clampFace(0)).toBe(1);
    expect(clampFace(9)).toBe(6);
    expect(clampFace(3.4)).toBe(3);
    expect(clampFace(Number.NaN)).toBe(1);
  });
});

describe('notation imposée', () => {
  it('impose la face au moteur 3D, jamais ne la laisse tirer', () => {
    expect(notationFor(4)).toBe('1d6@4');
    expect(notationFor(1)).toBe('1d6@1');
    expect(notationFor(6)).toBe('1d6@6');
  });

  it('n’émet jamais une notation hors du dé à six faces', () => {
    expect(notationFor(0)).toBe('1d6@1');
    expect(notationFor(42)).toBe('1d6@6');
  });
});

describe('lecture du résultat rendu', () => {
  const results = (value: number) => ({
    notation: '1d6@4',
    sets: [
      {
        num: 1,
        type: 'd6',
        sides: 6,
        rolls: [{ type: 'd6', sides: 6, id: 0, value, reason: 'forced' }],
        total: value,
      },
    ],
    modifier: 0,
    total: value,
  });

  it('lit la face effectivement immobilisée', () => {
    expect(readFaceValue(results(4))).toBe(4);
  });

  it('rend `null` quand le moteur n’a rien rendu du tout', () => {
    expect(readFaceValue(undefined)).toBeNull();
  });

  it('se rabat sur le total si le détail des dés manque', () => {
    expect(readFaceValue({ notation: '1d6@2', sets: [], modifier: 0, total: 2 })).toBe(2);
  });
});

describe('minutage de la mise en scène', () => {
  it('tient tout le jet dans le battement que la file lui donne', () => {
    for (const budget of [PACE.roll, PACE.rollRetry, Math.round(PACE.roll * 0.25)]) {
      const timing = stageTiming(budget);
      expect(timing.totalMs).toBe(budget);
      expect(timing.throwCapMs + timing.readMs + timing.leaveMs).toBeLessThanOrEqual(budget);
    }
  });

  it('laisse lire le dé posé avant le battement suivant', () => {
    // Sans cette marge, avec la variante des trois essais, un lancer chasserait
    // le précédent à l'instant même où sa valeur s'inscrit : on ne lirait rien.
    const timing = stageTiming(HOLD['dice-rolled']);
    expect(timing.totalMs - timing.leaveMs - timing.throwCapMs).toBeGreaterThanOrEqual(200);
    expect(timing.throwCapMs).toBeGreaterThanOrEqual(400);
  });

  it('garde un vrai jet sur un essai suivant, plus court', () => {
    const timing = stageTiming(PACE.rollRetry);
    expect(timing.throwCapMs).toBeGreaterThanOrEqual(MIN_THROW_MS);
    expect(timing.cssThrowMs).toBeLessThanOrEqual(timing.throwCapMs);
  });

  it('ne descend jamais à zéro, même à tempo écrasé', () => {
    const timing = stageTiming(0);
    expect(timing.totalMs).toBe(1);
    expect(timing.throwCapMs).toBeGreaterThanOrEqual(0);
  });
});

describe('choix du rendu', () => {
  const env = { webgl: true, reducedMotion: false, simplified: false };

  it('joue la 3D quand rien ne s’y oppose', () => {
    expect(pickMode(env)).toBe('webgl');
  });

  it('se replie sans WebGL, sans mouvement, ou sur demande du joueur', () => {
    expect(pickMode({ ...env, webgl: false })).toBe('css');
    expect(pickMode({ ...env, reducedMotion: true })).toBe('css');
    expect(pickMode({ ...env, simplified: true })).toBe('css');
  });
});

describe('trajectoire du cube de repli', () => {
  it('reste identique pour un même lancer : le cube ne saute pas au rendu suivant', () => {
    expect(tossFrom(12)).toEqual(tossFrom(12));
    expect(tossTurns(12)).toBe(tossTurns(12));
  });

  it('change d’un lancer à l’autre : deux jets ne se superposent pas', () => {
    const departures = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((id) => JSON.stringify(tossFrom(id))));
    expect(departures.size).toBeGreaterThan(4);
  });

  it('entre toujours dans le champ par le haut, et jamais de trop loin', () => {
    for (let id = 1; id < 200; id += 1) {
      const from = tossFrom(id);
      expect(from.y).toBeLessThan(0);
      expect(Math.abs(from.x)).toBeLessThanOrEqual(45);
      expect(tossTurns(id)).toBeGreaterThanOrEqual(2);
    }
  });
});
