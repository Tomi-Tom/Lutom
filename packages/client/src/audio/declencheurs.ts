/**
 * Ce qui fait du bruit, et quand.
 *
 * Tout sonne au moment où la file d'affichage (`lib/queue.ts`) joue un
 * battement, dans le même appel que `playBeat` : c'est l'instant où l'image
 * change. Jamais à la réception réseau — la file a souvent une ou deux
 * secondes de retard sur le serveur, et un son en avance trahit la suite.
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

/** Les sons d'un battement que la file vient de jouer. */
export function sonsDuBattement(beat: Beat): void {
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
