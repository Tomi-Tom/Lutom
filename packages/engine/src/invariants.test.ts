/**
 * Filet de sécurité principal du projet.
 *
 * On joue 2000 parties complètes, à graine fixe, sur toutes les combinaisons
 * valides des neuf variantes, et on vérifie à chaque action que le moteur
 * respecte ses propres invariants. Un scénario écrit à la main teste ce qu'on a
 * pensé à écrire ; ce fuzz teste le reste.
 *
 * Les vérifications de boucle passent par `invariant` et non par `expect` :
 * plusieurs centaines de milliers d'assertions par exécution, le matcher coûte
 * alors bien plus cher que le moteur lui-même. `expect` reste là où il éclaire
 * un échec, en fin de partie.
 */

import { describe, expect, it } from 'vitest';

import { boardIndex, HOME, isOnTrack, LADDER_START, STABLE } from './board.js';
import { chooseMove } from './bot.js';
import { applyAction, createGame, isValidPosition, OPTION_IDS } from './game.js';
import { createSeededRng } from './rng.js';
import { legalMoves } from './rules.js';
import type { GameEvent, GameState, LegalMove, RoomOptions } from './types.js';
import { viewFor } from './views.js';

function invariant(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Invariant violé : ${message}`);
}

/** Les 384 combinaisons valides : 2^9 moins celles qui croisent barrage et aucunSaut. */
function validCombinations(): RoomOptions[] {
  const combinations: RoomOptions[] = [];
  for (let mask = 0; mask < 1 << OPTION_IDS.length; mask += 1) {
    const options = {} as RoomOptions;
    OPTION_IDS.forEach((id, index) => {
      options[id] = (mask & (1 << index)) !== 0;
    });
    if (options.barrage && options.aucunSaut) continue;
    combinations.push(options);
  }
  return combinations;
}

const COMBINATIONS = validCombinations();
const GAMES = 2000;
/** Découpage en lots : un seul test de 2000 parties ne rend aucun compte. */
const BATCH = 250;
/** Un tour de table : tous les joueurs ont eu la main une fois. */
const MAX_ROUNDS = 800;
/** Borne dure sur le nombre d'actions, pour ne jamais boucler sans fin. */
const MAX_ACTIONS = 20000;

/** Une case du circuit ne porte jamais deux couleurs, ni trois chevaux. */
function checkOccupancy(state: GameState): void {
  const track = new Map<number, number[]>();
  for (let seat = 0; seat < state.playerCount; seat += 1) {
    const quadrant = state.quadrants[seat];
    const pawns = state.pawns[seat];
    invariant(quadrant !== undefined && pawns !== undefined, 'siège absent');
    if (quadrant === undefined || pawns === undefined) return;
    const ladder = new Set<number>();
    for (const position of pawns) {
      invariant(isValidPosition(position), `position illégale ${String(position)}`);
      if (position === STABLE || position === HOME) continue;
      if (position >= LADDER_START) {
        // Une marche par cheval : le barrage ne se forme jamais dans l'échelle.
        invariant(!ladder.has(position), `deux chevaux sur la marche ${String(position)}`);
        ladder.add(position);
        continue;
      }
      invariant(isOnTrack(position), `position hors circuit ${String(position)}`);
      const cell = boardIndex(quadrant, position);
      const occupants = track.get(cell) ?? [];
      occupants.push(seat);
      track.set(cell, occupants);
    }
  }
  const capacity = state.options.barrage ? 2 : 1;
  for (const [cell, occupants] of track) {
    const first = occupants[0];
    if (first === undefined) continue;
    invariant(
      occupants.every((seat) => seat === first),
      `deux couleurs sur la case ${String(cell)}`,
    );
    invariant(occupants.length <= capacity, `${String(occupants.length)} chevaux case ${String(cell)}`);
  }
}

function checkMoveShape(state: GameState, move: LegalMove): void {
  invariant(move.path.length > 0, 'trajet vide');
  invariant(move.path[move.path.length - 1] === move.to, 'le trajet ne finit pas à l’arrivée');
  invariant(isValidPosition(move.to), 'arrivée illégale');
  if (move.kind === 'out') {
    invariant(move.from === STABLE && move.to === 0, 'sortie mal formée');
  } else {
    invariant(move.from >= 0, 'départ illégal');
    // Le rebond est le seul mouvement rétrograde, et il reste dans l'échelle.
    if (move.to < move.from) invariant(move.bounced, 'recul sans rebond');
    if (move.bounced) {
      invariant(state.options.rebond, 'rebond sans la variante');
      invariant(move.to >= LADDER_START, 'rebond revenu sur le circuit');
      invariant(move.captures === null, 'le rebond a capturé');
    }
  }
  if (move.captures) {
    invariant(move.captures.seat !== state.current, 'capture de sa propre couleur');
    invariant(move.to < LADDER_START, 'capture dans l’échelle');
  }
}

function checkRollEvents(before: GameState, after: GameState, events: readonly GameEvent[]): void {
  const seat = before.current;
  let dice = 0;
  for (const event of events) {
    if (event.type !== 'dice-rolled') continue;
    invariant(event.seat === seat, 'dé annoncé pour un autre siège');
    invariant(event.value >= 1 && event.value <= 6, 'dé hors bornes');
    invariant(event.rerollIndex === before.rerollIndex + dice, 'rerollIndex incohérent');
    dice += 1;
  }
  invariant(dice >= 1, 'aucun dé annoncé');
  invariant(dice <= (before.options.troisEssais ? 3 : 1), 'trop de lancers');
  const passed = events.some(
    (event) => event.type === 'turn-passed' && event.reason === 'no-move',
  );
  if (passed) {
    // Aucun coup légal : le moteur passe la main lui-même, sans rien demander.
    invariant(after.current !== seat, 'la main n’a pas tourné');
    invariant(after.phase === 'await-roll' && after.die === null, 'phase incohérente');
  } else {
    invariant(after.phase === 'await-move' && after.die !== null, 'phase incohérente');
    invariant(after.current === seat, 'la main a tourné sans raison');
    invariant(
      after.die !== null && legalMoves(after, seat, after.die).length > 0,
      'attente de coup sans coup légal',
    );
  }
}

interface Outcome {
  winner: number;
  rounds: number;
  order: number[];
  homes: number;
  needed: number;
  playerCount: number;
}

function playGame(index: number): Outcome {
  const options = COMBINATIONS[index % COMBINATIONS.length];
  invariant(options !== undefined, 'combinaison absente');
  if (options === undefined) throw new Error('combinaison absente');
  const playerCount = 2 + (index % 3);
  const rng = createSeededRng(index * 7919 + 13);
  let state = createGame({ playerCount, options }, rng);
  let hands = 0;
  let seat = state.current;
  let actions = 0;

  while (state.status === 'playing') {
    actions += 1;
    invariant(actions < MAX_ACTIONS, 'partie sans fin');
    checkOccupancy(state);
    const frozen = JSON.stringify(state);

    if (state.phase === 'await-roll') {
      invariant(viewFor(state, state.current).die === null, 'dé exposé avant le lancer');
      const step = applyAction(state, { type: 'roll' }, rng, state.current);
      invariant(JSON.stringify(state) === frozen, 'état muté par roll');
      checkRollEvents(state, step.state, step.events);
      state = step.state;
    } else {
      const view = viewFor(state, state.current);
      invariant(view.legalMoves.length > 0, 'phase de coup sans coup');
      for (const move of view.legalMoves) checkMoveShape(state, move);
      // Une fois sur deux le bot, sinon un coup légal au hasard : les deux
      // politiques explorent des parties différentes.
      const random = view.legalMoves[rng.nextInt(view.legalMoves.length)];
      const move = index % 2 === 0 ? chooseMove(view) : random;
      invariant(move !== null && move !== undefined, 'coup manquant');
      if (!move) throw new Error('coup manquant');
      const step = applyAction(state, { type: 'move', pawn: move.pawn }, rng, state.current);
      invariant(JSON.stringify(state) === frozen, 'état muté par move');
      const last = step.events[step.events.length - 1];
      invariant(last !== undefined, 'coup sans événement');
      if (step.state.status === 'finished') {
        invariant(last?.type === 'game-end', 'game-end n’est pas le dernier événement');
      }
      state = step.state;
    }

    if (state.current !== seat) {
      hands += 1;
      seat = state.current;
    }
  }

  checkOccupancy(state);
  const winner = state.winner;
  invariant(winner !== null, 'partie terminée sans gagnant');
  if (winner === null) throw new Error('partie terminée sans gagnant');
  const pawns = state.pawns[winner] ?? [];
  return {
    winner,
    rounds: Math.ceil(hands / playerCount),
    order: [...state.order],
    homes: pawns.filter((position) => position === HOME).length,
    needed: options.victoireUnCheval ? 1 : state.pawnsPerPlayer,
    playerCount,
  };
}

describe('invariants sur 2000 parties complètes', () => {
  it('couvre les 384 combinaisons valides de variantes', () => {
    expect(COMBINATIONS).toHaveLength(384);
    expect(COMBINATIONS.every((options) => !(options.barrage && options.aucunSaut))).toBe(true);
  });

  for (let batch = 0; batch * BATCH < GAMES; batch += 1) {
    const first = batch * BATCH;
    const last = Math.min(first + BATCH, GAMES);
    it(`parties ${String(first)}..${String(last - 1)} : chacune se termine proprement`, () => {
      for (let index = first; index < last; index += 1) {
        const outcome = playGame(index);
        expect(outcome.homes).toBeGreaterThanOrEqual(outcome.needed);
        expect(outcome.order[0]).toBe(outcome.winner);
        expect([...outcome.order].sort((a, b) => a - b)).toEqual(
          Array.from({ length: outcome.playerCount }, (_, seat) => seat),
        );
        expect(outcome.rounds).toBeLessThan(MAX_ROUNDS);
      }
    }, 120_000);
  }
});
