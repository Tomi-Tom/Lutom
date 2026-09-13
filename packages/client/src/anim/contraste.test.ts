/**
 * Un accent ne s'emploie pas sur deux fonds — la leçon que Tartopom a payée
 * (docs/GAMES.md : « Le laiton donne 6,3:1 sur le noyer et 2,1:1 sur la
 * crème »). Le rapport de Lutom l'exige explicitement pour le laiton, posé
 * à la fois sur l'ardoise et sur la tôle crème.
 */
import { describe, expect, it } from 'vitest';

import { contraste } from './contraste.js';
import { LAITON_SUR_ARDOISE, LAITON_SUR_TOLE } from './tokens.js';

const ARDOISE = '#1B2A38';
const TOLE_CREME = '#F2E7CF';
const SEUIL_UI = 3; // WCAG, contraste minimal pour un élément d'interface

describe('un accent par fond', () => {
  it('le laiton sur ardoise et le laiton sur tôle crème ne sont pas la même valeur', () => {
    expect(LAITON_SUR_ARDOISE).not.toBe(LAITON_SUR_TOLE);
  });

  it('chaque version tient son contraste sur son propre fond', () => {
    expect(contraste(LAITON_SUR_ARDOISE, ARDOISE)).toBeGreaterThanOrEqual(SEUIL_UI);
    expect(contraste(LAITON_SUR_TOLE, TOLE_CREME)).toBeGreaterThanOrEqual(SEUIL_UI);
  });

  it('et chacune serait insuffisante sur l’autre fond — c’est bien pour cela qu’il en faut deux', () => {
    expect(contraste(LAITON_SUR_ARDOISE, TOLE_CREME)).toBeLessThan(SEUIL_UI);
    expect(contraste(LAITON_SUR_TOLE, ARDOISE)).toBeLessThan(SEUIL_UI);
  });

  it('le noir et le blanc donnent le rapport maximal, 21:1', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});
