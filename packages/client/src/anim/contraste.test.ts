/**
 * Les contrastes **tels qu'ils sont employés** : une couleur sur le fond où
 * elle est réellement posée.
 *
 * L'ancien test vérifiait que chaque laiton tenait sur *son* fond — et il
 * passait pendant que le plateau posait le laiton d'ardoise sur la tôle crème
 * (1,25:1, neuf repères) et le jaune paille sur sa case jaune (1,3:1). Une
 * palette juste ne suffit pas : on teste ici les couples (élément, fond), et
 * l'on vérifie dans le source que le plateau emploie bien ces valeurs-là.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { contraste, melange } from './contraste.js';
import {
  CAMPS,
  DANGER_SUR_TOLE,
  ENCRE_SUR_TOLE,
  LAITON_SUR_ARDOISE,
  LAITON_SUR_TOLE,
  TEINTE_CASE,
  TOLE_CLAIRE,
  TOLE_SOMBRE,
  TRAIT_NEUTRE,
} from './tokens.js';

const ARDOISE = '#1b2a38';
/** Le fond réel d'un panneau de siège : ardoise translucide sur le turf. */
const PANNEAU = '#0c2a22';
const SEUIL_UI = 3; // WCAG 1.4.11, élément graphique
const SEUIL_TEXTE = 4.5; // WCAG 1.4.3, texte courant

const TOLES = [TOLE_CLAIRE, TOLE_SOMBRE];
const source = (chemin: string) => readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8');

describe('sur la tôle du plateau', () => {
  it.each(CAMPS.map((camp) => [camp.label, camp] as const))('%s : étiquette d’écurie lisible (≥ 4,5:1)', (_, camp) => {
    for (const tole of TOLES) expect(contraste(camp.onTole, tole)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
  });

  it.each(CAMPS.map((camp) => [camp.label, camp] as const))('%s : la case du circuit se détache (≥ 3:1)', (_, camp) => {
    for (const tole of TOLES) {
      const teinte = melange(camp.color, tole, TEINTE_CASE);
      expect(contraste(camp.onTole, tole)).toBeGreaterThanOrEqual(SEUIL_UI);
      expect(contraste(camp.onTole, teinte)).toBeGreaterThanOrEqual(SEUIL_UI);
    }
  });

  it('une case hors jeu garde un trait visible', () => {
    for (const tole of TOLES) expect(contraste(TRAIT_NEUTRE, tole)).toBeGreaterThanOrEqual(SEUIL_UI);
  });

  it.each(CAMPS.map((camp) => [camp.label, camp] as const))(
    '%s : un cheval se détache de toute case, la sienne comprise (contour d’encre)',
    (_, camp) => {
      for (const tole of TOLES) {
        for (const fond of CAMPS) {
          // Case du circuit, case de sortie, marche la plus foncée de l'échelle.
          for (const alpha of [TEINTE_CASE, 0.45, 0.8]) {
            expect(contraste(ENCRE_SUR_TOLE, melange(fond.color, tole, alpha))).toBeGreaterThanOrEqual(SEUIL_UI);
          }
        }
      }
    },
  );

  it('anneau du cheval jouable, case offerte, prise possible, repères de laiton (≥ 3:1)', () => {
    for (const tole of TOLES) {
      expect(contraste(ENCRE_SUR_TOLE, tole)).toBeGreaterThanOrEqual(SEUIL_UI);
      expect(contraste(DANGER_SUR_TOLE, tole)).toBeGreaterThanOrEqual(SEUIL_UI);
      expect(contraste(LAITON_SUR_TOLE, tole)).toBeGreaterThanOrEqual(SEUIL_UI);
    }
  });

  it('le motif de casaque se lit sur la laque', () => {
    for (const camp of CAMPS) expect(contraste(camp.ink, camp.color)).toBeGreaterThanOrEqual(SEUIL_UI);
    expect(new Set(CAMPS.map((camp) => camp.motif)).size).toBe(CAMPS.length);
  });

  it('le plateau et les pions n’emploient plus le laiton d’ardoise, ni la laque pour écrire', () => {
    const plateau = source('../components/Board.tsx');
    const pion = source('../components/Pawn.tsx');
    expect(plateau).not.toContain('laiton-sur-ardoise');
    expect(pion).not.toContain('laiton-sur-ardoise');
    // L'étiquette de l'écurie est écrite en couleur « sur tôle ».
    expect(plateau).toMatch(/<text[^>]*?fill=\{camp\.onTole\}/s);
  });
});

describe('sur l’ardoise des panneaux', () => {
  it.each(CAMPS.map((camp) => [camp.label, camp] as const))('%s : libellé du camp lisible (≥ 4,5:1)', (_, camp) => {
    expect(contraste(camp.onArdoise, ARDOISE)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
    expect(contraste(camp.onArdoise, PANNEAU)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
  });

  it('le panneau écrit son camp dans cette couleur-là', () => {
    expect(source('../components/SeatPanel.tsx')).toContain('camp.onArdoise');
  });
});

describe('un accent par fond', () => {
  it('chaque laiton tient sur son fond, et pas sur l’autre', () => {
    expect(contraste(LAITON_SUR_ARDOISE, ARDOISE)).toBeGreaterThanOrEqual(SEUIL_UI);
    expect(contraste(LAITON_SUR_TOLE, TOLE_CLAIRE)).toBeGreaterThanOrEqual(SEUIL_UI);
    expect(contraste(LAITON_SUR_ARDOISE, TOLE_CLAIRE)).toBeLessThan(SEUIL_UI);
  });

  it('le noir et le blanc donnent le rapport maximal, 21:1', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});
