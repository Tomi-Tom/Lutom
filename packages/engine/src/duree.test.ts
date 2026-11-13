/**
 * Longueur d'une partie, mesurée par simulation.
 *
 * Le rapport de refonte (docs/refonte/audits/lutom.md) mesurait 497 jets à
 * quatre, environ 50 minutes, avec la victoire à quatre chevaux : c'est ce qui
 * a fait passer `victoireUnCheval` à ON par défaut. Ce test rejoue la mesure
 * sur le moteur actuel et sur le **vrai tempo d'affichage** (`displayMs` de
 * `pacing.ts`, animation des pions comprise), plus un temps de décision
 * humain fixe : 900 ms pour lancer, 400 ms pour un coup unique, 1,8 s pour un
 * vrai choix. Il empêche qu'un futur réglage par défaut, ou un tempo allongé,
 * fasse dériver la durée annoncée au salon (« Course courte, 4 à 8 min »).
 */
import { describe, expect, it } from 'vitest';

import { chooseAction } from './bot.js';
import { applyAction, createGame, DEFAULT_OPTIONS } from './game.js';
import { displayMs } from './pacing.js';
import { createSeededRng } from './rng.js';
import { dedupeEquivalentMoves } from './rules.js';
import type { RoomOptions } from './types.js';
import { viewFor } from './views.js';

/** Temps de décision humain, en millisecondes, plus un aller-retour réseau. */
const LANCER_MS = 900;
const COUP_UNIQUE_MS = 400;
const VRAI_CHOIX_MS = 1_800;
const RESEAU_MS = 40;
/** Borne haute annoncée par la formule « Course courte » (client/src/anim/formules.ts). */
const CIBLE_MINUTES = 8;
const NOMBRE_DE_PARTIES = 150;

function minutesDUnePartie(seed: number, options: RoomOptions, playerCount: number): number {
  const rng = createSeededRng(seed);
  let state = createGame({ playerCount, options }, rng);
  let ms = 0;
  let garde = 0;
  while (state.status !== 'finished') {
    garde += 1;
    if (garde > 20_000) throw new Error('partie sans fin — variantes bloquantes ?');
    const view = viewFor(state, state.current);
    if (state.phase === 'await-roll') ms += LANCER_MS;
    else ms += dedupeEquivalentMoves(view.legalMoves).length > 1 ? VRAI_CHOIX_MS : COUP_UNIQUE_MS;
    const step = applyAction(state, chooseAction(view), rng);
    ms += RESEAU_MS + displayMs(step.events);
    state = step.state;
  }
  return ms / 60_000;
}

function mediane(valeurs: readonly number[]): number {
  const triees = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(triees.length / 2);
  return triees.length % 2 === 0
    ? ((triees[milieu - 1] as number) + (triees[milieu] as number)) / 2
    : (triees[milieu] as number);
}

function medianeDesParties(options: RoomOptions, playerCount: number): number {
  return mediane(
    Array.from({ length: NOMBRE_DE_PARTIES }, (_, seed) =>
      minutesDUnePartie(seed + 1, options, playerCount),
    ),
  );
}

describe('durée d’une partie, réglages par défaut', () => {
  it(`tient sous ${String(CIBLE_MINUTES)} minutes à quatre (médiane)`, () => {
    expect(medianeDesParties(DEFAULT_OPTIONS, 4)).toBeLessThanOrEqual(CIBLE_MINUTES);
  });

  it('dure au moins deux minutes à deux : le tempo n’a pas été vidé', () => {
    expect(medianeDesParties(DEFAULT_OPTIONS, 2)).toBeGreaterThanOrEqual(2);
  });
});
