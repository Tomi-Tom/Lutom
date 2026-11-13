/**
 * Machine à états d'une partie.
 *
 * `applyAction` est immuable : elle ne touche jamais l'état reçu et renvoie un
 * état neuf accompagné des événements survenus (R144). Le serveur relaie ces
 * événements au client, qui s'en sert pour cadencer ses animations.
 *
 * Deux entrées seulement produisent un état : `applyAction`, pilotée par le
 * joueur, et `timeoutTurn`, pilotée par le serveur (D15).
 */

import { HOME, quadrantsFor, STABLE } from './board.js';
import { chooseMove } from './bot.js';
import { hasPawnInPlay, homeCount, legalMoves, pawnsOf, sortieValues } from './rules.js';
import {
  elementAt,
  IllegalActionError,
  type Action,
  type GameEvent,
  type GameState,
  type GameStep,
  type Rng,
  type RoomOptions,
} from './types.js';
import { viewFor } from './views.js';

/** Valeurs par défaut des neuf variantes (R101). */
export const DEFAULT_OPTIONS: RoomOptions = {
  rebond: true,
  troisEssais: true,
  sortie1ou6: false,
  barrage: false,
  aucunSaut: false,
  sortieProtegee: false,
  deuxChevaux: false,
  // Rentrer les quatre chevaux, à quatre joueurs, prend une médiane de 37 min
  // (près de 600 jets, mesure du 13 nov. 2026 sur le tempo de `pacing.ts`).
  // Le premier cheval rentré ramène la partie à 4 à 8 min : c'est la formule
  // « Course courte » du salon, et le défaut depuis la refonte (RULES.md §11.8).
  victoireUnCheval: true,
  // L'usage des familles (chaque marche au chiffre inscrit) allonge nettement
  // la fin de partie (D22) : proposé à la table, jamais imposé.
  escalierAuChiffre: false,
};

/** Identifiants des variantes, dans l'ordre d'affichage de l'interface. */
export const OPTION_IDS: readonly (keyof RoomOptions)[] = [
  'rebond',
  'troisEssais',
  'sortie1ou6',
  'barrage',
  'aucunSaut',
  'sortieProtegee',
  'deuxChevaux',
  'victoireUnCheval',
  'escalierAuChiffre',
];

/** Faces du dé. Le moteur n'en connaît pas d'autre (D20). */
export const DIE_FACES = 6;
/** Six consécutifs au-delà desquels le coup est annulé (R85). */
export const MAX_SIX_STREAK = 3;
/** Lancers accordés quand aucun cheval n'est en piste (R110). */
export const THREE_TRIES = 3;

export interface GameSetup {
  playerCount: number;
  /** Options brutes : elles passent systématiquement par `sanitizeOptions`. */
  options?: unknown;
}

/**
 * Normalise les options reçues du client (R102).
 *
 * Le serveur ne fait jamais confiance au client : une clé inconnue est ignorée,
 * une clé absente prend son défaut, une valeur non booléenne est refusée. Le
 * couple `barrage` + `aucunSaut` est refusé ici, et nulle part ailleurs, même
 * si le client a été trafiqué (R138).
 */
export function sanitizeOptions(raw: unknown): RoomOptions {
  const source: Record<string, unknown> =
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const options: RoomOptions = { ...DEFAULT_OPTIONS };
  for (const id of OPTION_IDS) {
    const value = source[id];
    if (value === undefined) continue;
    if (typeof value !== 'boolean') {
      throw new IllegalActionError(`Option « ${id} » : booléen attendu`);
    }
    options[id] = value;
  }
  if (options.barrage && options.aucunSaut) {
    throw new IllegalActionError(
      'Les options « barrage » et « aucunSaut » sont incompatibles',
    );
  }
  return options;
}

/**
 * Crée une partie. Le premier joueur est tiré au sort, sans lancer d'ouverture
 * ni événement : le tirage n'est pas un coup (R18, R19, D17).
 */
export function createGame(setup: GameSetup, rng: Rng): GameState {
  const { playerCount } = setup;
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
    throw new IllegalActionError(`Nombre de joueurs invalide : ${String(playerCount)}`);
  }
  const options = sanitizeOptions(setup.options);
  const pawnsPerPlayer = options.deuxChevaux ? 2 : 4;
  const pawns = Array.from({ length: playerCount }, () =>
    Array.from({ length: pawnsPerPlayer }, () => STABLE),
  );
  return {
    options,
    playerCount,
    pawnsPerPlayer,
    quadrants: quadrantsFor(playerCount),
    pawns,
    current: rng.nextInt(playerCount),
    phase: 'await-roll',
    die: null,
    sixStreak: 0,
    rerollIndex: 0,
    status: 'playing',
    winner: null,
    order: [],
  };
}

/**
 * Donne la main au siège suivant. Les compteurs propres au tour repartent de
 * zéro, quel que soit le motif du changement (R83, R89).
 */
function passHand(state: GameState): GameState {
  return {
    ...state,
    current: (state.current + 1) % state.playerCount,
    phase: 'await-roll',
    die: null,
    sixStreak: 0,
    rerollIndex: 0,
  };
}

/**
 * Classement d'arrivée partiel, purement informatif (R98, D16) : le gagnant,
 * puis les autres par chevaux rentrés, avancement cumulé et siège.
 */
function finishOrder(state: GameState, winner: number): number[] {
  const progress = (seat: number): number =>
    pawnsOf(state, seat).reduce((total, position) => total + Math.max(position, 0), 0);
  const others = Array.from({ length: state.playerCount }, (_, seat) => seat)
    .filter((seat) => seat !== winner)
    .sort((a, b) => {
      const homes = homeCount(state, b) - homeCount(state, a);
      if (homes !== 0) return homes;
      const advance = progress(b) - progress(a);
      if (advance !== 0) return advance;
      return a - b;
    });
  return [winner, ...others];
}

export function applyAction(
  state: GameState,
  action: Action,
  rng: Rng,
  actor?: number,
): GameStep {
  if (state.status === 'finished') {
    throw new IllegalActionError('La partie est terminée');
  }
  // `Action` ne porte pas de siège : le serveur passe l'émetteur pour que le
  // moteur refuse lui-même une action venue d'un autre joueur (R23).
  if (actor !== undefined && actor !== state.current) {
    throw new IllegalActionError(`Ce n'est pas au siège ${String(actor)} de jouer`);
  }
  switch (action.type) {
    case 'roll':
      return applyRoll(state, rng);
    case 'move':
      return applyMove(state, action.pawn);
  }
}

/**
 * Lance le dé et, s'il n'ouvre aucun coup, passe la main de bout en bout.
 * Le client n'a jamais à décider de passer : la détection est déjà dans
 * `legalMoves`, elle reste au même endroit (R91, D6).
 */
function applyRoll(state: GameState, rng: Rng): GameStep {
  if (state.phase !== 'await-roll') {
    throw new IllegalActionError('Le dé a déjà été lancé');
  }
  const seat = state.current;
  const events: GameEvent[] = [];
  // Les trois tentatives sont une seule décision du joueur : lancer (R111, D5).
  const attempts = state.options.troisEssais && !hasPawnInPlay(state, seat) ? THREE_TRIES : 1;
  const openings = sortieValues(state.options);
  let rerollIndex = state.rerollIndex;
  let value = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    value = rng.nextInt(DIE_FACES) + 1;
    events.push({ type: 'dice-rolled', seat, value, rerollIndex });
    rerollIndex += 1;
    if (openings.includes(value)) break;
  }
  // Seul le dé retenu alimente la série de 6 ; les tentatives perdues sont sans
  // effet, et de toute façon suivies d'un passage de main (R84, R113).
  const sixStreak = value === DIE_FACES ? state.sixStreak + 1 : 0;
  const rolled: GameState = { ...state, die: value, sixStreak, rerollIndex, phase: 'await-move' };

  // Troisième 6 : le tour est annulé dès le dé, sans faire choisir un cheval
  // pour rien (R86, R87, D3). Aucun cheval ne bouge, la main passe.
  if (sixStreak >= MAX_SIX_STREAK) {
    events.push(
      { type: 'turn-cancelled', seat, reason: 'three-sixes' },
      { type: 'turn-passed', seat, reason: 'no-move' },
    );
    return { state: passHand(rolled), events };
  }

  if (legalMoves(rolled, seat, value).length === 0) {
    events.push({ type: 'turn-passed', seat, reason: 'no-move' });
    return { state: passHand(rolled), events };
  }
  return { state: rolled, events };
}

function applyMove(state: GameState, pawn: number): GameStep {
  if (state.phase !== 'await-move' || state.die === null) {
    throw new IllegalActionError('Il faut lancer le dé avant de jouer');
  }
  const seat = state.current;
  const die = state.die;
  const move = legalMoves(state, seat, die).find((candidate) => candidate.pawn === pawn);
  if (!move) {
    throw new IllegalActionError(`Coup illégal pour le cheval ${String(pawn)}`);
  }

  // Filet pour une partie enregistrée par un serveur plus ancien, qui laissait
  // choisir un cheval sur le troisième 6 : le coup est vérifié, puis annulé.
  // `applyRoll` ne produit plus cet état (R86).
  if (state.sixStreak >= MAX_SIX_STREAK) {
    return {
      state: passHand(state),
      events: [
        { type: 'turn-cancelled', seat, reason: 'three-sixes' },
        { type: 'turn-passed', seat, reason: 'no-move' },
      ],
    };
  }

  const pawns = state.pawns.map((row) => [...row]);
  const own = elementAt(pawns, seat, 'siège');
  const events: GameEvent[] = [];

  if (move.kind === 'out') {
    own[move.pawn] = 0;
    events.push({ type: 'pawn-out', seat, pawn: move.pawn });
  } else {
    own[move.pawn] = move.to;
    events.push({
      type: 'pawn-moved',
      seat,
      pawn: move.pawn,
      from: move.from,
      to: move.to,
      path: [...move.path],
    });
    if (move.bounced) {
      events.push({
        type: 'pawn-bounced',
        seat,
        pawn: move.pawn,
        overshoot: move.from + die - HOME,
      });
    }
  }

  if (move.captures) {
    const victim = move.captures;
    elementAt(pawns, victim.seat, 'siège')[victim.pawn] = STABLE;
    events.push({ type: 'pawn-captured', seat: victim.seat, pawn: victim.pawn, by: seat });
  }
  if (move.to === HOME) {
    events.push({ type: 'pawn-home', seat, pawn: move.pawn });
  }

  const played: GameState = { ...state, pawns, die: null };
  const needed = state.options.victoireUnCheval ? 1 : state.pawnsPerPlayer;
  if (homeCount(played, seat) >= needed) {
    const order = finishOrder(played, seat);
    events.push({ type: 'game-end', winner: seat, order });
    return {
      state: { ...played, status: 'finished', winner: seat, order, phase: 'await-roll' },
      events,
    };
  }

  // Un 1 de sortie ne fait pas rejouer : seul le 6 ouvre une relance (R80, R115).
  if (die === DIE_FACES) {
    events.push({ type: 'extra-turn', seat });
    return { state: { ...played, phase: 'await-roll' }, events };
  }
  // Fin de tour ordinaire : le passage de main est implicite, sans événement (R143).
  return { state: passHand(played), events };
}

/**
 * Dépassement de temps : le serveur joue le coup à la place du joueur (R94).
 *
 * Perdre son tour pour avoir hésité punissait surtout le meilleur coup du jeu,
 * un 6 qui fait rejouer ; le remplaçant d'un absent, lui, jouait déjà. Le coup
 * d'office est celui du robot, **sans écart** : le plus sûr qu'il voie. Si le
 * dé n'est pas encore lancé, il est lancé, puis le coup est joué dans la
 * foulée — un joueur absent ne coûte pas deux échéances à la table.
 *
 * Le moteur ne mesure rien : c'est le serveur qui décide de l'échéance (D15, D32).
 */
export function timeoutTurn(state: GameState, seat: number, rng: Rng): GameStep {
  if (state.status === 'finished') {
    throw new IllegalActionError('La partie est terminée');
  }
  if (seat !== state.current) {
    throw new IllegalActionError(`Le siège ${String(seat)} n'a pas la main`);
  }
  const events: GameEvent[] = [];
  let current = state;
  if (current.phase === 'await-roll') {
    const rolled = applyRoll(current, rng);
    events.push(...rolled.events);
    current = rolled.state;
    // Aucun coup, troisième 6 : la main est déjà passée.
    if (current.current !== seat || current.phase !== 'await-move') {
      return { state: current, events };
    }
  }
  const move = chooseMove(viewFor(current, seat));
  if (!move) {
    // Impossible en principe : `applyRoll` passe la main faute de coup.
    events.push({ type: 'turn-passed', seat, reason: 'timeout' });
    return { state: passHand(current), events };
  }
  const played = applyMove(current, move.pawn);
  return { state: played.state, events: [...events, ...played.events] };
}

/** Vrai si la position est une valeur atteignable par un cheval (R7). */
export function isValidPosition(position: number): boolean {
  return Number.isInteger(position) && position >= STABLE && position <= HOME;
}
