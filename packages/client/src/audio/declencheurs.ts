/**
 * Ce qui fait du bruit, et quand.
 *
 * Tout sonne quand la file d'affichage (`lib/queue.ts`) joue un battement,
 * jamais à la réception réseau — la file a souvent une ou deux secondes de
 * retard sur le serveur, et un son en avance trahit la suite.
 *
 * Et pas tout à fait dans l'appel de `playBeat` : React doit encore dessiner
 * l'étape, ce qui prend une à plusieurs images. Mesuré en partie réelle, le
 * son partait ainsi 50 à 250 ms avant le pion. On le pose donc à l'image
 * suivante (`requestAnimationFrame`, qui passe après le rendu), c'est-à-dire
 * avec le premier dessin du mouvement. Onglet caché : pas d'image, pas de son
 * — sinon tout ce qui s'est joué en arrière-plan éclaterait au retour.
 *
 * Tous les joueurs sonnent, pas seulement soi : on entend la table. Seul le
 * dé secoué part du clic (`lib/actions.ts`), parce que c'est le geste du
 * joueur lui-même et qu'il doit répondre tout de suite.
 */

import { LADDER_START, type GameEvent } from '@lutom/engine';

import type { Beat } from '../lib/queue.js';
import * as sons from './bruitages.js';

type Deplacement = Extract<GameEvent, { type: 'pawn-moved' }>;

/** Vrai si la case `index` du trajet est la première marche de l'escalier. */
export function entreDansLEscalier(event: Deplacement, index: number): boolean {
  const ici = event.path[index];
  if (ici === undefined || ici < LADDER_START) return false;
  const avant = index === 0 ? event.from : event.path[index - 1];
  return avant !== undefined && avant < LADDER_START;
}

/**
 * Au-delà, mieux vaut se taire. Large exprès : une machine qui rame dessine
 * aussi l'image en retard, et le son qui l'attend reste juste. En partie
 * réelle sur une machine lente (images de 200 à 450 ms pendant les jets 3D),
 * une limite à 250 ms rendait muet un dé sur dix.
 */
export const RETARD_MAX_MS = 1000;

type Planificateur = (son: () => void) => void;

const aLImage: Planificateur = (son) => {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (typeof requestAnimationFrame !== 'function') {
    son();
    return;
  }
  const demande = performance.now();
  requestAnimationFrame(() => {
    if (performance.now() - demande <= RETARD_MAX_MS) son();
  });
};

let planifier: Planificateur = aLImage;

/** Pour les tests : jouer tout de suite, ou selon une horloge à soi. `null` remet l'image. */
export function reglerPlanificateur(autre: Planificateur | null): void {
  planifier = autre ?? aLImage;
}

/** Les sons d'un battement que la file vient de jouer, posés sur son image. */
export function sonsDuBattement(beat: Beat): void {
  if (beat.event === null) return;
  // Le dé, lui, ne part qu'au rendu d'après : la scène du dé passe en
  // « jet » dans un effet, une fois l'étape dessinée. Une image de plus.
  if (beat.event.type === 'dice-rolled') planifier(() => planifier(() => jouerBattement(beat)));
  else planifier(() => jouerBattement(beat));
}

function jouerBattement(beat: Beat): void {
  const event = beat.event;
  if (event === null) return;
  switch (event.type) {
    case 'dice-rolled':
      sons.deJete();
      break;
    case 'pawn-out':
      sons.sortie();
      break;
    case 'pawn-moved': {
      const index = beat.step?.index ?? 0;
      const count = beat.step?.count ?? 1;
      if (entreDansLEscalier(event, index)) sons.escalier();
      // Un « toc » par case, qui monte ; la dernière case pose le pion.
      if (index === count - 1) sons.pionPose();
      else sons.pas(index);
      break;
    }
    case 'pawn-captured':
      sons.prise();
      break;
    case 'pawn-home':
      sons.arrive();
      break;
    case 'extra-turn':
      sons.six();
      break;
    case 'game-end':
      sons.victoire();
      break;
    // Rebond, troisième 6, main passée : la bannière parle, pas de son prévu.
    case 'pawn-bounced':
    case 'turn-cancelled':
    case 'turn-passed':
      break;
  }
}
