/**
 * Tempo de la table, partagé par le serveur et le client.
 *
 * Le serveur envoie un coup d'un bloc : un dé, un trajet de six cases, une
 * prise, une arrivée. Le client le **raconte** dans le temps, battement par
 * battement (`client/src/lib/queue.ts`). Le serveur, lui, doit savoir combien
 * dure ce récit : sans cela, un robot jouait son cheval au moment exact où le
 * dé se posait à l'écran, et trois robots d'affilée mangeaient jusqu'à 10 s du
 * temps de l'humain suivant (audit des règles, constat 5).
 *
 * Ce fichier est la seule source de ces durées, d'après le tableau « Rythme »
 * de l'audit des règles (13 nov. 2026). Trois familles de mouvement :
 *
 * - **immédiat** : réponse au geste (le dé, les pas d'un cheval) ;
 * - **posé** : une information à lire (main passée, troisième 6) ;
 * - **rebond** : un événement à fêter (sortie, prise, arrivée, victoire).
 *
 * Toutes les valeurs sont en millisecondes. Le moteur reste pur : l'aléa du
 * temps de réflexion vient d'un `Rng` injecté.
 */

import type { GameEvent, Rng } from './types.js';

/** Les durées d'affichage, une par moment de la partie. */
export const PACE = {
  /** Le dé roule, se pose, se laisse lire. Immédiat. */
  roll: 780,
  /** Deuxième et troisième essais d'un même lancer (`troisEssais`) : on a compris. Posé. */
  rollRetry: 520,
  /** Un pas de cheval, d'une case à la suivante. Immédiat. */
  step: 130,
  /** Les deux derniers pas : le cheval freine avant de se poser. Immédiat. */
  stepBrake: 150,
  /** Nombre de pas freinés en fin de trajet. */
  brakeSteps: 2,
  /** Pause d'arrivée, une fois le dernier pas joué. Posé. */
  arrive: 220,
  /** Sortie d'écurie : cloche et barrière. Rebond. */
  out: 450,
  /** Demi-tour au centre. Rebond. */
  bounce: 420,
  /** Impact d'une prise : le mangeur secoue la case. Rebond. */
  captureImpact: 120,
  /** Retour du cheval mangé à son écurie. Rebond. */
  captureReturn: 650,
  /** Cheval rentré au centre. Rebond. */
  home: 900,
  /** « Rejoue » sur un 6. Rebond. */
  extraTurn: 480,
  /** Troisième 6, tour annulé dès le dé. Posé. */
  cancelled: 950,
  /** Main passée faute de coup. Posé. */
  passed: 520,
  /** Fin de partie, avant le tableau final. Rebond. */
  gameEnd: 1400,
} as const;

/**
 * Temps laissé au joueur pour une décision, compté à partir du moment où il
 * peut agir (fin de l'affichage du coup précédent). À l'échéance, le serveur
 * joue le coup d'office (R94).
 */
export const TURN_TIMEOUT_MS = 20_000;

/**
 * Durée des battements d'un trajet de `length` cases : un par case, le dernier
 * étant la pause d'arrivée. Un trajet vide compte comme une case.
 */
export function stepHoldsMs(length: number): number[] {
  const count = Math.max(1, length);
  return Array.from({ length: count }, (_, index) => {
    if (index === count - 1) return PACE.arrive;
    return index >= count - 1 - PACE.brakeSteps ? PACE.stepBrake : PACE.step;
  });
}

/**
 * Durée des battements d'un événement, dans l'ordre où le client les joue.
 * `previous` est l'événement qui le précède dans le même lot, s'il y en a un.
 */
export function eventHoldsMs(event: GameEvent, previous?: GameEvent): number[] {
  switch (event.type) {
    case 'dice-rolled':
      return [previous?.type === 'dice-rolled' ? PACE.rollRetry : PACE.roll];
    case 'pawn-out':
      return [PACE.out];
    case 'pawn-moved':
      return stepHoldsMs(event.path.length);
    case 'pawn-bounced':
      return [PACE.bounce];
    case 'pawn-captured':
      return [PACE.captureImpact + PACE.captureReturn];
    case 'pawn-home':
      return [PACE.home];
    case 'extra-turn':
      return [PACE.extraTurn];
    case 'turn-cancelled':
      return [PACE.cancelled];
    case 'turn-passed':
      return [PACE.passed];
    case 'game-end':
      return [PACE.gameEnd];
  }
}

/** Durée totale d'un événement à l'écran. */
export function eventHoldMs(event: GameEvent, previous?: GameEvent): number {
  return eventHoldsMs(event, previous).reduce((total, hold) => total + hold, 0);
}

/**
 * Durée du récit d'un lot d'événements : ils se jouent l'un après l'autre.
 * C'est le temps pendant lequel le joueur suivant ne peut pas encore agir.
 */
export function displayMs(events: readonly GameEvent[]): number {
  let total = 0;
  events.forEach((event, index) => {
    total += eventHoldMs(event, index > 0 ? events[index - 1] : undefined);
  });
  return total;
}

/** Une loi de temps de réflexion : médiane, dispersion et bornes. */
export interface ThinkLaw {
  median: number;
  /** Écart-type du logarithme : 0,4 donne un p90 vers 1,7 fois la médiane. */
  sigma: number;
  min: number;
  max: number;
}

/** Temps de réflexion des robots, log-normal comme celui d'un humain. */
export const BOT_THINK = {
  /** Lancer le dé. */
  roll: { median: 450, sigma: 0.4, min: 250, max: 1200 },
  /** Un seul coup possible : on le voit, on le joue. */
  moveForced: { median: 700, sigma: 0.35, min: 400, max: 1600 },
  /** Un vrai choix entre plusieurs chevaux. */
  moveChoice: { median: 1300, sigma: 0.4, min: 400, max: 3000 },
  /** Juste après s'être fait manger : un peu plus lent. */
  shakenFactor: 1.3,
} as const;

/** Tirage uniforme dans ]0, 1[ à partir d'un `Rng` entier. */
function unit(rng: Rng): number {
  return (rng.nextInt(1_000_000) + 0.5) / 1_000_000;
}

/** Tirage log-normal borné (Box-Muller). */
export function sampleThinkMs(law: ThinkLaw, rng: Rng): number {
  const gauss = Math.sqrt(-2 * Math.log(unit(rng))) * Math.cos(2 * Math.PI * unit(rng));
  return Math.round(Math.min(law.max, Math.max(law.min, law.median * Math.exp(law.sigma * gauss))));
}

export interface BotThinkContext {
  /** Le dé reste à lancer. */
  phase: 'await-roll' | 'await-move';
  /** Nombre de coups réellement différents (`dedupeEquivalentMoves`). */
  choices: number;
  /** Le robot vient de se faire manger un cheval. */
  shaken?: boolean;
}

/**
 * Temps de réflexion d'un robot, **après** la fin de l'affichage du coup
 * précédent. Jamais un métronome : deux tirages successifs diffèrent.
 */
export function botThinkMs(context: BotThinkContext, rng: Rng): number {
  const law =
    context.phase === 'await-roll'
      ? BOT_THINK.roll
      : context.choices > 1
        ? BOT_THINK.moveChoice
        : BOT_THINK.moveForced;
  const base = sampleThinkMs(law, rng);
  return context.shaken ? Math.round(base * BOT_THINK.shakenFactor) : base;
}
