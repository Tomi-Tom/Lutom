/**
 * Types du domaine, partagés par le moteur, le serveur et le client.
 *
 * Tout ce qui décrit une partie tient ici, sans logique : les modules de règles
 * importent ce fichier, jamais l'inverse. C'est ce qui garantit l'absence de
 * cycle entre `rules`, `game` et `views`.
 */

/**
 * Source d'aléa injectée. Le moteur ne connaît ni `Math.random` ni horloge :
 * une graine fixe rejoue une partie à l'identique, condition nécessaire aux
 * tests de scénarios longs (R151, R153).
 */
export interface Rng {
  nextInt(maxExclusive: number): number;
}

/** Erreur d'action illégale : le serveur la traduit en message au client. */
export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalActionError';
  }
}

/**
 * Accès indexé sûr.
 *
 * Le jeu compte de 2 à 4 joueurs : aucun tableau du modèle n'a de longueur
 * fixe, donc aucun tuple ne peut décrire les sièges. Plutôt que de propager des
 * `undefined` ou de les masquer par une assertion, on lève : un index hors
 * bornes est une erreur de programmation, pas un état de jeu.
 */
export function elementAt<T>(items: readonly T[], index: number, label: string): T {
  const value = items[index];
  if (value === undefined) {
    throw new RangeError(`${label} hors bornes : ${String(index)}`);
  }
  return value;
}

/** Les neuf variantes, et rien d'autre (R101, D28). */
export interface RoomOptions {
  /** Rebond à l'arrivée : le surplus fait reculer dans l'échelle (R103). */
  rebond: boolean;
  /** Trois lancers quand aucun cheval n'est en piste (R110). */
  troisEssais: boolean;
  /** Sortir avec un 1 ou un 6 (R114). */
  sortie1ou6: boolean;
  /** Deux chevaux d'une couleur forment un mur (R119). */
  barrage: boolean;
  /** Interdit de sauter par-dessus un cheval (R126). */
  aucunSaut: boolean;
  /** Les cases de sortie des couleurs en jeu sont des refuges (R132). */
  sortieProtegee: boolean;
  /** Partie courte : 2 chevaux par joueur (R136). */
  deuxChevaux: boolean;
  /** Victoire au premier cheval rentré (R137). */
  victoireUnCheval: boolean;
  /**
   * Escalier au chiffre, comme à la maison : arrêt exact au pied de l'échelle,
   * puis chaque marche au chiffre inscrit, et un 6 pour le centre (R138 bis).
   * Désactivé par défaut.
   */
  escalierAuChiffre: boolean;
}

/** `await-roll` : le joueur courant doit lancer ; `await-move` : il doit jouer. */
export type TurnPhase = 'await-roll' | 'await-move';

export type GameStatus = 'playing' | 'finished';

/**
 * État complet d'une partie. Il ne contient aucune information cachée : la
 * position des chevaux est publique, et le dé n'y figure qu'une fois lancé.
 * `viewFor` n'en retire donc rien, il ne fait qu'ajouter les coups légaux.
 */
export interface GameState {
  readonly options: RoomOptions;
  readonly playerCount: number;
  readonly pawnsPerPlayer: number;
  /** Quadrant géométrique de chaque siège, figé à la création (R12). */
  readonly quadrants: readonly number[];
  /** `pawns[seat][pawn]` : position dans le repère de la couleur (R7). */
  readonly pawns: readonly (readonly number[])[];
  readonly current: number;
  readonly phase: TurnPhase;
  /** Valeur du dé en attente de coup, `null` en phase `await-roll`. */
  readonly die: number | null;
  /** Six consécutifs du joueur courant (R83). */
  readonly sixStreak: number;
  /** Rang du prochain lancer dans la série du joueur courant (R27). */
  readonly rerollIndex: number;
  readonly status: GameStatus;
  readonly winner: number | null;
  /** Classement final, informatif, vide tant que la partie court (R98). */
  readonly order: readonly number[];
}

export type Action = { type: 'roll' } | { type: 'move'; pawn: number };

export type GameEvent =
  | { type: 'dice-rolled'; seat: number; value: number; rerollIndex: number }
  | { type: 'pawn-out'; seat: number; pawn: number }
  | { type: 'pawn-moved'; seat: number; pawn: number; from: number; to: number; path: number[] }
  | { type: 'pawn-bounced'; seat: number; pawn: number; overshoot: number }
  | { type: 'pawn-captured'; seat: number; pawn: number; by: number }
  | { type: 'pawn-home'; seat: number; pawn: number }
  | { type: 'extra-turn'; seat: number }
  | { type: 'turn-cancelled'; seat: number; reason: 'three-sixes' }
  | { type: 'turn-passed'; seat: number; reason: 'no-move' | 'timeout' }
  | { type: 'game-end'; winner: number; order: number[] };

export interface GameStep {
  state: GameState;
  events: GameEvent[];
}

/** Cheval désigné sans ambiguïté, toutes couleurs confondues. */
export interface PawnRef {
  seat: number;
  pawn: number;
}

/**
 * Coup légal entièrement décrit.
 *
 * Le client a besoin de la destination pour surligner, le bot du gain pour
 * choisir, l'autoplay du trajet pour animer : renvoyer autre chose qu'un coup
 * complet obligerait chacun d'eux à réimplémenter la règle (D13).
 */
export interface LegalMove {
  pawn: number;
  kind: 'out' | 'move';
  from: number;
  to: number;
  /** Positions traversées, arrivée incluse, départ exclu ; `[0]` pour `out`. */
  path: number[];
  bounced: boolean;
  captures: PawnRef | null;
}
