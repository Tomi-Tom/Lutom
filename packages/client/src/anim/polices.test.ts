/**
 * Les polices chargées habillent-elles vraiment quelque chose ?
 *
 * `index.html` demande trois familles à Google Fonts, et le joueur les paie à
 * chaque visite. La direction artistique (docs/refonte/audits/lutom.md,
 * section D) leur donne à chacune un emploi : Archivo pour le corps, **Archivo
 * Black pour les titres et la valeur du dé**, JetBrains Mono pour le seul code
 * de table. Une famille chargée que personne ne pose est deux fois un défaut :
 * un téléchargement pour rien, et un titre qui ment sur l'identité.
 *
 * Vérification visuelle du 14 septembre 2026, sur https://ludotom.tombp.fr :
 * les 46 éléments de texte de l'accueil calculaient tous la même famille,
 * `Archivo` — « LUTOM » et « GAGNÉ » compris. La règle `.affiche` existait
 * depuis la tâche 5.2 mais n'était posée sur aucun sélecteur atteint par le
 * rendu. D'où ce test, qui tient l'emploi et pas seulement le chargement.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// `import.meta.url` n'est pas une adresse de fichier sous jsdom : la racine du
// paquet est le dossier depuis lequel Vitest est lancé.
const racine = process.cwd();
const lire = (chemin: string): string => readFileSync(join(racine, chemin), 'utf8');

const HTML = lire('index.html');
// Commentaires retirés : sans cela, ils se collent au sélecteur qui les suit.
const CSS = `${lire('src/styles.css')}\n${lire('src/dice/dice.css')}`.replace(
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
  it('index.html charge bien les trois familles de la direction artistique', () => {
    expect(HTML).toContain('family=Archivo:');
    expect(HTML).toContain('family=Archivo+Black');
    expect(HTML).toContain('family=JetBrains+Mono');
  });

  it('la police d’affiche est posée par au moins une règle', () => {
    expect(selecteursPosant('--font-display').length).toBeGreaterThan(0);
  });

  it('et chacune de ces règles atteint quelque chose que le jeu rend', () => {
    // Une règle dont aucune classe n'apparaît dans un composant ne peindra
    // jamais rien : c'est exactement ce qui est arrivé à `.affiche`.
    for (const selecteur of selecteursPosant('--font-display')) {
      const classes = classesDe(selecteur);
      expect(
        classes.some((classe) => CLASSES_RENDUES.has(classe)),
        `« ${selecteur} » ne rencontre aucune classe posée par un composant`,
      ).toBe(true);
    }
  });

  it('le nom du jeu et le verdict de fin portent l’affiche, pas le corps de texte', () => {
    // Les deux plus gros caractères du jeu ; ils viennent du cadre commun,
    // qui n'écrit aucune police — c'est donc ici qu'ils la reçoivent.
    const poses = selecteursPosant('--font-display').join(' | ');
    expect(poses).toContain('arcade-dos-titre');
    expect(poses).toContain('arcade-fin-verdict');
  });

  it('la valeur du dé aussi : c’est un chiffre d’affiche, pas une phrase', () => {
    expect(selecteursPosant('--font-display').join(' | ')).toContain('dice-numeral');
  });
});
