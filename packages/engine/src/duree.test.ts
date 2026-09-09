/**
 * Longueur d'une partie, mesurée par simulation.
 *
 * Le rapport de refonte (docs/refonte/audits/lutom.md) a mesuré une médiane
 * de 497 jets à quatre joueurs avec les réglages par défaut — environ
 * 50 minutes, à 1,46 s par jet (THROW_MS + READ_MS + LEAVE_MS du client). Ce
 * test rejoue la même mesure sur le moteur actuel, avec le robot de la
 * maison (`chooseAction`), pour vérifier que la cible tient AVANT de
 * changer `DEFAULT_OPTIONS`, et pour empêcher qu'un futur réglage par défaut
 * fasse à nouveau dériver la durée d'une partie sans que personne ne le
 * remarque.
 */
import { describe, expect, it } from 'vitest';

import { chooseAction } from './bot.js';
import { applyAction, createGame, DEFAULT_OPTIONS } from './game.js';
import { createSeededRng } from './rng.js';
import type { RoomOptions } from './types.js';
import { viewFor } from './views.js';

/** THROW_MS + READ_MS + LEAVE_MS de packages/client/src/dice/useDiceStage.ts. */
const SECONDES_PAR_JET = (560 + 600 + 300) / 1000;
const CIBLE_MINUTES = 10;
const NOMBRE_DE_PARTIES = 150;

function jetsDUnePartie(seed: number, options: RoomOptions, playerCount: number): number {
  const rng = createSeededRng(seed);
  let state = createGame({ playerCount, options }, rng);
  let jets = 0;
  let garde = 0;
  while (state.status !== 'finished') {
    garde += 1;
    if (garde > 20_000) throw new Error('partie sans fin — variantes bloquantes ?');
    const view = viewFor(state, state.current);
    const action = chooseAction(view);
    const step = applyAction(state, action, rng);
    jets += step.events.filter((event) => event.type === 'dice-rolled').length;
    state = step.state;
  }
  return jets;
}

function mediane(valeurs: readonly number[]): number {
  const triees = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(triees.length / 2);
  return triees.length % 2 === 0
    ? ((triees[milieu - 1] as number) + (triees[milieu] as number)) / 2
    : (triees[milieu] as number);
}

function medianeDesParties(options: RoomOptions, playerCount: number): number {
  const jets = Array.from({ length: NOMBRE_DE_PARTIES }, (_, seed) =>
    jetsDUnePartie(seed + 1, options, playerCount),
  );
  return mediane(jets);
}

describe('durée d’une partie, réglages par défaut, 4 joueurs', () => {
  it(`tient sous ${String(CIBLE_MINUTES)} minutes (médiane, robot de la maison)`, () => {
    const jets = medianeDesParties(DEFAULT_OPTIONS, 4);
    const minutes = (jets * SECONDES_PAR_JET) / 60;
    expect(minutes).toBeLessThanOrEqual(CIBLE_MINUTES + 2); // tolérance de mesure
  });
});
