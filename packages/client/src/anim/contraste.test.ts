/**
 * Les contrastes **tels qu'ils sont employés** : une couleur sur le fond où
 * elle est réellement posée.
 *
 * L'ancien test vérifiait que chaque laiton tenait sur *son* fond — et il
 * passait pendant que le plateau posait le laiton d'ardoise sur la tôle crème
 * (1,25:1, neuf repères) et le jaune sur sa case jaune (1,3:1). Une palette
 * juste ne suffit pas : on teste ici les couples (élément, fond) du Grenier,
 * et l'on vérifie dans le source que les composants emploient ces valeurs-là.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ENCRE, ETIQUETTE_ECURIE, PAPIER } from '../grenier/peinture.js';
import { contraste } from './contraste.js';
import { CAMPS } from './tokens.js';

/** Le papier clair des fiches, de l'étiquette et des boutons (`--papier-clair`). */
const PAPIER_CLAIR = '#f4ebd3';
const SEUIL_UI = 3; // WCAG 1.4.11, élément graphique
const SEUIL_TEXTE = 4.5; // WCAG 1.4.3, texte courant

const source = (chemin: string) => readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8');
const parCamp = CAMPS.map((camp) => [camp.label, camp] as const);

describe('écrire la couleur d’un camp sur le papier', () => {
  it.each(parCamp)('%s : le nom du camp se lit sur les fiches et la feuille de match (≥ 4,5:1)', (_, camp) => {
    expect(contraste(camp.onPaper, PAPIER)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
    expect(contraste(camp.onPaper, PAPIER_CLAIR)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
  });

  it('les fiches et la feuille de match écrivent le camp dans cette couleur-là', () => {
    expect(source('../components/SeatPanel.tsx')).toContain('camp.onPaper');
    expect(source('../components/Overlays.tsx')).toContain('camp.onPaper');
    // Et la feuille de style écrit ce texte avec `--camp-papier`, pas `--camp`.
    expect(source('../grenier/grenier.css')).toMatch(/color:\s*var\(--camp-papier\)/);
  });
});

describe('sur le carton du plateau', () => {
  it.each(parCamp)('%s : « Écurie des … » se lit sur la toile de son écurie (≥ 4,5:1)', (_, camp) => {
    const encre = camp.quadrant === 3 ? ENCRE : ETIQUETTE_ECURIE;
    expect(contraste(encre, camp.color)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
  });

  it('le plateau écrit les écuries avec ces encres-là', () => {
    expect(source('../grenier/peinture.ts')).toContain('q === 3 ? ENCRE : ETIQUETTE_ECURIE');
  });

  it('l’encre du carton se lit sur le papier (traits, numéros, croix)', () => {
    expect(contraste(ENCRE, PAPIER)).toBeGreaterThanOrEqual(SEUIL_TEXTE);
  });
});

describe('un second repère que la couleur', () => {
  it('chaque camp a son nombre de filets de hêtre, tous différents', () => {
    const filets = CAMPS.map((camp) => camp.filets);
    expect(new Set(filets).size).toBe(CAMPS.length);
  });

  it('rouge et vert ne se distinguent pas par la seule luminance : les filets portent la différence', () => {
    const rouge = CAMPS[0];
    const vert = CAMPS[2];
    if (rouge === undefined || vert === undefined) throw new Error('camps manquants');
    // Daltonisme protan/deutan : en niveaux de gris, rouge et vert sont proches.
    expect(contraste(rouge.color, vert.color)).toBeLessThan(SEUIL_UI);
    expect(rouge.filets).not.toBe(vert.filets);
  });
});

describe('outil', () => {
  it('le noir et le blanc donnent le rapport maximal, 21:1', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});
