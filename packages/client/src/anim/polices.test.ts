/**
 * Les polices chargées habillent-elles vraiment quelque chose ?
 *
 * La direction « Le Grenier » emploie trois familles, servies avec le jeu (en
 * latin seulement) : Gloock pour les titres, les étiquettes et le nom du jeu,
 * IM Fell French Canon pour le texte imprimé, Reenie Beanie pour tout ce qui
 * est écrit à la main. Une famille chargée que personne ne pose est deux fois
 * un défaut : un téléchargement pour rien, et un titre qui ment sur
 * l'identité.
 *
 * Vérification visuelle du 14 septembre 2026 : « LUTOM » et « GAGNÉ »
 * calculaient la police du corps de texte, la règle d'affiche n'étant posée
 * sur aucune classe rendue. D'où ce test, qui tient l'emploi et pas seulement
 * le chargement.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// `import.meta.url` n'est pas une adresse de fichier sous jsdom : la racine du
// paquet est le dossier depuis lequel Vitest est lancé.
const racine = process.cwd();
const lire = (chemin: string): string => readFileSync(join(racine, chemin), 'utf8');

const MAIN = lire('src/main.tsx');
// Commentaires retirés : sans cela, ils se collent au sélecteur qui les suit.
const CSS = `${lire('src/styles.css')}\n${lire('src/grenier/grenier.css')}\n${lire('src/grenier/accueil.css')}`.replace(
  /\/\*[\s\S]*?\*\//g,
  ' ',
);

/** Tout le source des composants, tests exclus : ce que le rendu produit. */
function sources(dossier: string): string[] {
  const textes: string[] = [];
  for (const entree of readdirSync(join(racine, dossier), { withFileTypes: true })) {
    const chemin = `${dossier}/${entree.name}`;
    if (entree.isDirectory()) textes.push(...sources(chemin));
    else if (/\.tsx?$/.test(entree.name) && !entree.name.includes('.test.')) {
      textes.push(lire(chemin));
    }
  }
  return textes;
}

/**
 * Les classes que les composants écrivent vraiment.
 *
 * Les commentaires sont retirés d'abord : ce dépôt commente en français, et
 * « l'affiche » y apparaît en toutes lettres — une recherche naïve croirait la
 * classe posée alors qu'elle n'est que racontée. On ne garde ensuite que le
 * contenu des chaînes, là où vivent les `className`.
 */
function classesRendues(): Set<string> {
  const code = sources('src')
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const jetons = new Set<string>();
  for (const chaine of code.matchAll(/(['"`])([^'"`\n]*)\1/g)) {
    for (const jeton of (chaine[2] ?? '').split(/[\s{}]+/)) if (jeton) jetons.add(jeton);
  }
  return jetons;
}

const CLASSES_RENDUES = classesRendues();

/**
 * Les sélecteurs des règles qui posent `var(<jeton>)` comme famille.
 *
 * Lecture volontairement grossière — une règle est « `sélecteurs { corps }` » —
 * mais suffisante : la feuille de Lutom n'imbrique de règle nulle part.
 */
function selecteursPosant(jeton: string): string[] {
  const trouves: string[] = [];
  for (const regle of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selecteur = (regle[1] ?? '').trim();
    const corps = regle[2] ?? '';
    if (!new RegExp(`font-family:\\s*var\\(${jeton}\\)`).test(corps)) continue;
    if (selecteur.startsWith('@') || selecteur.includes('--')) continue;
    trouves.push(selecteur);
  }
  return trouves;
}

/** Les classes d'un sélecteur, telles qu'elles s'écrivent dans le rendu. */
const classesDe = (selecteur: string): string[] =>
  [...selecteur.matchAll(/\.([A-Za-z][\w-]*)/g)].map((trouve) => trouve[1] ?? '');

describe('les polices annoncées servent vraiment', () => {
  it('main.tsx sert les trois familles du Grenier, en latin seulement', () => {
    expect(MAIN).toContain('@fontsource/gloock/latin-400.css');
    expect(MAIN).toContain('@fontsource/im-fell-french-canon/latin-400.css');
    expect(MAIN).toContain('@fontsource/reenie-beanie/latin-400.css');
  });

  it('chacune est posée par au moins une règle qui atteint une classe rendue', () => {
    for (const jeton of ['--font-titre', '--font-texte', '--font-main']) {
      const poses = selecteursPosant(jeton);
      expect(poses.length, jeton).toBeGreaterThan(0);
      expect(
        poses.some((selecteur) => classesDe(selecteur).some((classe) => CLASSES_RENDUES.has(classe))),
        `${jeton} ne rencontre aucune classe posée par un composant`,
      ).toBe(true);
    }
  });

  it('le nom du jeu, le verdict de fin et l’étiquette du tour portent le titre', () => {
    const poses = selecteursPosant('--font-titre').join(' | ');
    expect(poses).toContain('couvercle-titre');
    expect(poses).toContain('arcade-fin-verdict');
    expect(poses).toContain('etiquette-titre');
  });
});
