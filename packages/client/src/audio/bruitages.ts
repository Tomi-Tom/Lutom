/**
 * Les bruits de la table — de vrais sons, enregistrés.
 *
 * Kenney et Freesound, tout en CC0 (voir `public/sounds/LICENCES.md`). Ce
 * module ne dit que *quoi* jouer ; la banque (`banque.ts`) dit *comment*, et
 * les déclencheurs (`declencheurs.ts`) disent *quand*.
 */

import { bus, contexte, deverrouiller } from '@tombp/arcade';

import { creerBanque, type Banque, type EntreeJournal } from './banque.js';
import { DECALAGE_BOING_S, PROGRESSION_PAS } from './catalogue.js';

declare global {
  interface Window {
    /** Journal des sons joués, rempli seulement s'il existe (vérification Playwright). */
    __lutomSons?: (EntreeJournal & { horodatage: number })[];
  }
}

function baseDesSons(): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}sounds/`;
}

let banque: Banque | null = null;

function laBanque(): Banque {
  banque ??= creerBanque({
    contexte,
    sortie: bus,
    charger: async (url) => {
      const reponse = await fetch(url);
      if (!reponse.ok) throw new Error(`${url} : ${String(reponse.status)}`);
      return reponse.arrayBuffer();
    },
    base: baseDesSons(),
    maintenant: () => performance.now(),
    aleatoire: Math.random,
    differer: (travail) => {
      const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: object) => void })
        .requestIdleCallback;
      if (ric) ric(travail, { timeout: 1500 });
      else setTimeout(travail, 200);
    },
    journal: (entree) => {
      if (typeof window !== 'undefined' && window.__lutomSons) {
        window.__lutomSons.push({ ...entree, horodatage: performance.now() });
      }
    },
  });
  return banque;
}

/** Pour les tests : repart d'une banque neuve. */
export function oublierBanque(): void {
  banque = null;
  secoueA = null;
}

/**
 * Au premier geste : ouvre le contexte partagé de l'arcade (dans le
 * gestionnaire même, sans rien d'asynchrone avant — iOS l'exige) et lance le
 * chargement. `deverrouiller` ne crée le contexte qu'une fois : le bouton de
 * son et nous parlons au même.
 */
export function eveillerSons(): void {
  if (!deverrouiller()) return;
  void laBanque().precharger();
}

const GESTES = ['pointerdown', 'keydown', 'touchend'] as const;

/**
 * Écoute le premier geste de la page. L'accueil ne charge rien : c'est
 * l'appui, n'importe lequel, qui ouvre la table.
 */
export function armerPremierGeste(cible: Window = window): () => void {
  const retirer = (): void => {
    for (const type of GESTES) cible.removeEventListener(type, surGeste, true);
  };
  function surGeste(): void {
    retirer();
    eveillerSons();
  }
  for (const type of GESTES) cible.addEventListener(type, surGeste, true);
  return retirer;
}

/**
 * Le dé secoué doit s'entendre un minimum avant d'être jeté : en local, le
 * serveur répond en quelques millisecondes et le geste passerait inaperçu.
 */
export const SECOUE_MIN_S = 0.25;

/** Instant (horloge du contexte) où l'on a commencé à secouer, `null` sinon. */
let secoueA: number | null = null;

/** Clic sur « Lancer » (ou Espace, ou relance automatique) : le dé est secoué. */
export function deSecoue(): void {
  const b = laBanque();
  if (b.jouer('de-secoue') !== null) secoueA = contexte()?.currentTime ?? null;
}

/** Le dé part sur la table : on cesse de le secouer, il roule. */
export function deJete(): void {
  const b = laBanque();
  const ctx = contexte();
  if (secoueA !== null && ctx) {
    b.arreter('de-secoue', Math.max(0, secoueA + SECOUE_MIN_S - ctx.currentTime), 0.08);
  }
  secoueA = null;
  b.jouer('de-jete');
}

/** Un pas de trajet : `rang` 0 pour la première case, +2 % de hauteur à chaque case. */
export function pas(rang: number): void {
  laBanque().jouer('pas', { vitesse: PROGRESSION_PAS ** Math.max(0, rang) });
}

/** Le pion se pose sur sa dernière case. */
export function pionPose(): void {
  laBanque().jouer('pion-pose');
}

/** Un 6 : le pion sort de l'écurie. */
export function sortie(): void {
  laBanque().jouer('sortie');
}

/** La prise : le choc, puis le « boing » du pion renvoyé, 80 ms plus tard. */
export function prise(): void {
  const b = laBanque();
  if (b.jouer('prise') === null) return;
  b.jouer('boing', { retard: DECALAGE_BOING_S });
}

/** Un 6 qui fait rejouer. */
export function six(): void {
  laBanque().jouer('six');
}

/** Le pion quitte le tour du plateau et monte l'escalier. */
export function escalier(): void {
  laBanque().jouer('escalier');
}

/** Un pion arrive au centre. */
export function arrive(): void {
  laBanque().jouer('arrive');
}

export function victoire(): void {
  laBanque().jouer('victoire');
}

/** Allume ou éteint l'ambiance (elle attend son fichier s'il le faut). */
export function ambiance(active: boolean): void {
  laBanque().ambiance(active);
}
