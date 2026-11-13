/**
 * Tempo partagé : durées d'affichage et réflexion des robots (constat 5).
 */

import { describe, expect, it } from 'vitest';

import {
  BOT_THINK,
  botThinkMs,
  displayMs,
  eventHoldsMs,
  PACE,
  stepHoldsMs,
} from './pacing.js';
import { createSeededRng } from './rng.js';
import type { GameEvent } from './types.js';

describe('durées d’affichage', () => {
  it('un trajet se joue case par case, freine sur les deux derniers pas, puis se pose', () => {
    expect(stepHoldsMs(6)).toEqual([
      PACE.step,
      PACE.step,
      PACE.step,
      PACE.stepBrake,
      PACE.stepBrake,
      PACE.arrive,
    ]);
    expect(stepHoldsMs(1)).toEqual([PACE.arrive]);
    expect(stepHoldsMs(0)).toEqual([PACE.arrive]);
  });

  it('les essais suivants d’un même lancer sont plus brefs que le premier', () => {
    const first: GameEvent = { type: 'dice-rolled', seat: 0, value: 2, rerollIndex: 0 };
    const second: GameEvent = { type: 'dice-rolled', seat: 0, value: 3, rerollIndex: 1 };
    expect(eventHoldsMs(first)).toEqual([PACE.roll]);
    expect(eventHoldsMs(second, first)).toEqual([PACE.rollRetry]);
  });

  it('additionne un lot dans l’ordre : dé, trajet, prise', () => {
    const events: GameEvent[] = [
      { type: 'dice-rolled', seat: 0, value: 3, rerollIndex: 0 },
      { type: 'pawn-moved', seat: 0, pawn: 0, from: 10, to: 13, path: [11, 12, 13] },
      { type: 'pawn-captured', seat: 1, pawn: 0, by: 0 },
    ];
    expect(displayMs(events)).toBe(
      PACE.roll + PACE.stepBrake * 2 + PACE.arrive + PACE.captureImpact + PACE.captureReturn,
    );
    expect(displayMs([])).toBe(0);
  });
});

describe('réflexion des robots', () => {
  function sample(n: number, phase: 'await-roll' | 'await-move', choices: number, shaken = false) {
    const rng = createSeededRng(42);
    return Array.from({ length: n }, () => botThinkMs({ phase, choices, shaken }, rng));
  }
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const sd = (xs: number[]) => {
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  };

  it('pas de métronome : écart-type au-dessus de 150 ms sur 10 000 tirages', () => {
    const choice = sample(10_000, 'await-move', 3);
    expect(sd(choice)).toBeGreaterThan(150);
    expect(Math.abs(median(choice) - BOT_THINK.moveChoice.median)).toBeLessThan(80);
    expect(Math.min(...choice)).toBeGreaterThanOrEqual(BOT_THINK.moveChoice.min);
    expect(Math.max(...choice)).toBeLessThanOrEqual(BOT_THINK.moveChoice.max);
  });

  it('lance vite, hésite quand il a un vrai choix, plus encore après une prise', () => {
    const roll = median(sample(4000, 'await-roll', 0));
    const forced = median(sample(4000, 'await-move', 1));
    const choice = median(sample(4000, 'await-move', 3));
    const shaken = median(sample(4000, 'await-move', 3, true));
    expect(roll).toBeLessThan(forced);
    expect(forced).toBeLessThan(choice);
    expect(shaken / choice).toBeGreaterThan(1.2);
  });
});
