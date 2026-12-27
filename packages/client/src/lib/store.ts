/**
 * État client.
 *
 * Deux vérités cohabitent ici, et il faut les distinguer pour comprendre le
 * reste : `game` est l'état du serveur, immédiatement à jour, seul autorisé à
 * décider ce qui est jouable ; `pawns` est ce qu'on *voit*, qui traîne derrière
 * le temps des animations. C'est la file (`queue.ts`) qui rapproche l'un de
 * l'autre, battement par battement, et qui les recale à la fin de chaque lot.
 *
 * Aucun composant ne doit déduire une position depuis `game.pawns` pour
 * dessiner : il verrait le résultat avant le mouvement.
 */

import { create } from 'zustand';

import type { GameEvent, GameView, RoomView, SyncPayload } from '@lutom/engine';

import { campOf } from '../anim/tokens.js';
import type { Beat } from './queue.js';

export interface Notice {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

/** Bannière courte déclenchée par un évènement du moteur. */
export interface Announcement {
  id: number;
  text: string;
  detail: string | null;
  /** Siège concerné, pour colorer la bannière au camp. `null` si la table entière est visée. */
  seat: number | null;
  tone: 'good' | 'bad' | 'neutral';
}

/** Dernier lancer mis en scène. `id` change même à valeur égale, pour rejouer l'animation. */
export interface RollView {
  id: number;
  seat: number;
  value: number;
  /** Rang du lancer dans la série : 1er, 2e ou 3e essai de `troisEssais`. */
  rerollIndex: number;
  /**
   * Le dé s'est posé à l'écran. Avant, la face n'existe nulle part ailleurs
   * que sur le dé qui roule : ni dans le bandeau, ni dans le panneau, ni en
   * grand. C'est la scène du dé qui le pose (`settleRoll`) ; la file le pose
   * aussi au battement suivant, filet pour un onglet en arrière-plan.
   */
  settled: boolean;
  /** Temps que la file accorde à ce lancer, en ms : le dé doit s'y poser et s'y lire. */
  budgetMs: number;
}

/**
 * Le tour tel que la table le **raconte** : à qui, dans quelle phase, combien
 * de 6 d'affilée, partie en cours ou finie.
 *
 * `game.current` et `game.phase` sont la vérité du serveur, posée au début de
 * chaque lot : lus pour dessiner, ils annonçaient « À vous » pendant que le
 * cheval de l'adversaire marchait encore (jusqu'à 3,9 s d'avance) et ouvraient
 * l'écran de fin au premier pas du cheval gagnant. Le tour affiché, lui, n'est
 * avancé que par la file : à la clôture d'un lot, ou quand un évènement passe
 * la main. Le serveur ne garde que l'autorisation d'agir (`game` + `syncing`).
 */
export interface ShownTurn {
  current: number;
  phase: GameView['phase'];
  status: GameView['status'];
  sixStreak: number;
}

export function shownTurnOf(game: GameView): ShownTurn {
  return { current: game.current, phase: game.phase, status: game.status, sixStreak: game.sixStreak };
}

/**
 * La partie vue à travers le tour affiché : mêmes chevaux, mêmes options,
 * mais le tour, la phase et l'état de la partie sont ceux que la table raconte.
 * C'est ce que lisent le bandeau, les panneaux, le cadre du plateau.
 */
export function withShownTurn(game: GameView, shown: ShownTurn | null): GameView {
  if (shown === null) return game;
  return { ...game, ...shown };
}

/** Évènement en cours de mise en scène, tel que la file le sert. */
export interface BeatView {
  id: number;
  event: GameEvent;
  /** Temps de pose du battement : les mouvements s'y règlent. */
  hold: number;
  /** Rang du pas dans un trajet (`pawn-moved`). */
  step?: { index: number; count: number };
  /** Dernier pas d'une prise : la victime sous le mangeur. */
  impact?: { seat: number; pawn: number };
}

interface StoreState {
  connected: boolean;
  /** Partie sur un seul téléphone : aucune table en ligne derrière. */
  local: boolean;
  playerId: string | null;
  room: RoomView | null;
  game: GameView | null;
  /** Positions affichées, `pawns[seat][pawn]` dans le repère de la couleur. */
  pawns: number[][];
  roll: RollView | null;
  beat: BeatView | null;
  /** Tour raconté par la file, `null` hors partie. Voir `ShownTurn`. */
  shown: ShownTurn | null;
  /** Vrai tant que l'affichage n'a pas rattrapé le serveur : on neutralise les actions. */
  syncing: boolean;
  /** `serverNow - Date.now()` au moment de l'ancrage. `null` avant le premier `sync`. */
  clockOffset: number | null;
  notices: Notice[];
  announcements: Announcement[];

  setConnected: (connected: boolean) => void;
  setPlayerId: (playerId: string | null) => void;
  setSyncing: (syncing: boolean) => void;
  pushNotice: (message: string, tone?: 'info' | 'error') => void;
  dismissNotice: (id: number) => void;
  dismissAnnouncement: (id: number) => void;
  /** Le dé du lancer `id` est posé : sa face peut se lire partout. */
  settleRoll: (id: number) => void;
  applyState: (payload: SyncPayload) => void;
  playBeat: (beat: Beat) => void;
  reset: () => void;
}

/** Au-delà, les messages se recouvrent au lieu d'informer. */
const MAX_NOTICES = 3;
const MAX_ANNOUNCEMENTS = 2;

let sequence = 0;
const nextId = (): number => (sequence += 1);

/**
 * Écart au-delà duquel on réancre l'horloge, en millisecondes.
 *
 * On ne recalcule pas le décalage à chaque `sync` : la latence varie, et un
 * décompte qui sautille d'une demi-seconde en arrière est pire qu'un décompte
 * un peu faux. On ne bouge que si l'écart devient visible — après une veille de
 * la machine, ou un changement d'heure système.
 */
export const CLOCK_RESYNC_MS = 2_000;

/** Décalage à retenir, en millisecondes, `serverNow - clientNow`. */
export function nextClockOffset(
  current: number | null,
  serverNow: number,
  clientNow: number,
): number {
  const observed = serverNow - clientNow;
  if (current === null) return observed;
  return Math.abs(observed - current) > CLOCK_RESYNC_MS ? observed : current;
}

/**
 * Temps restant au tour, en millisecondes, jamais négatif.
 *
 * `turnDeadline` est exprimé dans l'horloge du serveur : on lui compare une
 * heure locale *corrigée*, jamais `Date.now()` brut. Une machine décalée de
 * dix minutes afficherait sinon un tour éternel ou déjà perdu.
 */
export function remainingTurnMs(
  deadline: number | null,
  offset: number | null,
  clientNow: number,
): number {
  if (deadline === null) return 0;
  return Math.max(0, deadline - (clientNow + (offset ?? 0)));
}

function cloneRows(rows: readonly (readonly number[])[]): number[][] {
  return rows.map((row) => [...row]);
}

/** Vrai si l'affichage ne décrit plus la même partie : autre effectif, autre nombre de chevaux. */
function shapeChanged(displayed: readonly (readonly number[])[], game: GameView): boolean {
  if (displayed.length !== game.pawns.length) return true;
  return displayed.some((row, seat) => row.length !== (game.pawns[seat]?.length ?? -1));
}

/** Filet : passé le battement du dé, sa face est forcément posée. */
function settled(roll: RollView | null): RollView | null {
  return roll === null || roll.settled ? roll : { ...roll, settled: true };
}

function placePawn(
  pawns: readonly (readonly number[])[],
  move: { seat: number; pawn: number; position: number },
): number[][] {
  return pawns.map((row, seat) =>
    seat === move.seat ? row.map((value, pawn) => (pawn === move.pawn ? move.position : value)) : [...row],
  );
}

export const useStore = create<StoreState>((set) => ({
  connected: false,
  local: false,
  playerId: null,
  room: null,
  game: null,
  pawns: [],
  roll: null,
  beat: null,
  shown: null,
  syncing: false,
  clockOffset: null,
  notices: [],
  announcements: [],

  setConnected: (connected) => set({ connected }),
  setPlayerId: (playerId) => set({ playerId }),
  setSyncing: (syncing) => set({ syncing }),

  // Un joueur qui s'acharne sur un cheval interdit ne doit pas noyer l'écran :
  // on ignore la répétition immédiate et on ne garde que les derniers messages.
  pushNotice: (message, tone = 'info') =>
    set((state) => {
      const last = state.notices[state.notices.length - 1];
      if (last !== undefined && last.message === message) return state;
      return {
        notices: [...state.notices, { id: nextId(), message, tone }].slice(-MAX_NOTICES),
      };
    }),

  dismissNotice: (id) =>
    set((state) => ({ notices: state.notices.filter((notice) => notice.id !== id) })),

  dismissAnnouncement: (id) =>
    set((state) => ({
      announcements: state.announcements.filter((announcement) => announcement.id !== id),
    })),

  settleRoll: (id) =>
    set((state) =>
      state.roll === null || state.roll.id !== id || state.roll.settled
        ? state
        : { roll: { ...state.roll, settled: true } },
    ),

  applyState: (payload) =>
    set((state) => ({
      room: payload.room,
      game: payload.game,
      clockOffset: nextClockOffset(state.clockOffset, payload.serverNow, Date.now()),
      // Nouvelle partie, première synchronisation ou reprise après coupure :
      // l'affichage n'a rien à rattraper, il adopte l'état tel quel.
      pawns:
        payload.game === null
          ? []
          : shapeChanged(state.pawns, payload.game)
            ? cloneRows(payload.game.pawns)
            : state.pawns,
      roll: payload.game === null ? null : state.roll,
      // Le tour affiché suit la file ; il n'est adopté tel quel qu'à l'arrivée
      // (première synchronisation, reprise, nouvelle partie).
      shown:
        payload.game === null
          ? null
          : state.shown === null || shapeChanged(state.pawns, payload.game)
            ? shownTurnOf(payload.game)
            : state.shown,
    })),

  playBeat: (beat) =>
    set((state) => {
      // Battement de clôture : l'affichage se recale sur la vérité du serveur.
      // C'est ce qui rend la file auto-réparatrice, sans jamais dériver.
      if (beat.event === null) {
        const shown = state.game === null ? null : shownTurnOf(state.game);
        return {
          pawns: state.game === null ? [] : cloneRows(state.game.pawns),
          beat: null,
          roll: settled(state.roll),
          shown,
          // La fin s'ouvre : aucune annonce ne doit se poser sur la carte.
          announcements:
            shown?.status === 'finished' && state.shown?.status !== 'finished'
              ? []
              : state.announcements,
        };
      }

      const event = beat.event;
      const announcement = describe(event, state.room, state.beat?.event ?? null);
      // La main change pendant le récit : la table le dit à ce moment-là, pas
      // au début du lot ni à sa fin.
      const handsOver =
        state.game !== null &&
        (event.type === 'turn-passed' || event.type === 'extra-turn') &&
        state.game.status === 'playing';
      return {
        shown: handsOver && state.game !== null ? shownTurnOf(state.game) : state.shown,
        pawns: beat.move === null ? state.pawns : placePawn(state.pawns, beat.move),
        beat: {
          id: nextId(),
          event,
          hold: beat.hold,
          ...(beat.step === undefined ? {} : { step: beat.step }),
          ...(beat.impact === undefined ? {} : { impact: beat.impact }),
        },
        roll:
          event.type === 'dice-rolled'
            ? {
                id: nextId(),
                seat: event.seat,
                value: event.value,
                rerollIndex: event.rerollIndex,
                settled: false,
                budgetMs: beat.hold,
              }
            : settled(state.roll),
        announcements:
          announcement === null
            ? state.announcements
            : [...state.announcements, announcement].slice(-MAX_ANNOUNCEMENTS),
      };
    }),

  reset: () =>
    set({
      local: false,
      room: null,
      game: null,
      playerId: null,
      pawns: [],
      roll: null,
      beat: null,
      shown: null,
      syncing: false,
      announcements: [],
    }),
}));

/** Le joueur local, tel que la table le décrit. */
export function selectMe(state: { room: RoomView | null; playerId: string | null }) {
  if (state.room === null || state.playerId === null) return undefined;
  const id = state.playerId;
  return state.room.players.find((player) => player.id === id);
}

export function nameAtSeat(room: RoomView | null, seat: number): string {
  const player = room?.players.find((candidate) => candidate.seat === seat);
  return player?.name ?? `Siège ${String(seat + 1)}`;
}

/** Camp d'un siège, via le quadrant que le moteur lui a attribué (D2). */
export function campAtSeat(game: GameView | null, seat: number) {
  return campOf(game?.quadrants[seat] ?? seat);
}

/**
 * Traduit un évènement en bannière lisible, ou `null` s'il n'en mérite pas.
 *
 * Tout n'est pas à annoncer : un déplacement se voit sur le plateau, et une
 * bannière par case ferait du bruit. On ne dit que ce que le plateau ne montre
 * pas de lui-même — pourquoi la main passe, pourquoi le coup est annulé.
 */
function describe(
  event: GameEvent,
  room: RoomView | null,
  previous: GameEvent | null,
): Announcement | null {
  switch (event.type) {
    case 'pawn-captured':
      return {
        id: nextId(),
        text: `${nameAtSeat(room, event.by)} mange un cheval`,
        detail: `${nameAtSeat(room, event.seat)} retourne à l’écurie`,
        seat: event.by,
        tone: 'bad',
      };
    case 'pawn-bounced':
      return {
        id: nextId(),
        text: 'Rebond !',
        detail: `${String(event.overshoot)} de trop, le cheval redescend`,
        seat: event.seat,
        tone: 'neutral',
      };
    case 'pawn-home':
      return {
        id: nextId(),
        text: `${nameAtSeat(room, event.seat)} rentre un cheval`,
        detail: null,
        seat: event.seat,
        tone: 'good',
      };
    case 'extra-turn':
      return {
        id: nextId(),
        text: 'Six — on rejoue',
        detail: null,
        seat: event.seat,
        tone: 'good',
      };
    case 'turn-cancelled':
      return {
        id: nextId(),
        text: 'Troisième 6 : tour annulé',
        detail: 'la main passe',
        seat: event.seat,
        tone: 'bad',
      };
    case 'turn-passed':
      // Après un troisième 6, « tour annulé » a déjà dit que la main passe.
      if (previous?.type === 'turn-cancelled') return null;
      return {
        id: nextId(),
        text: event.reason === 'timeout' ? 'Temps écoulé' : 'Aucun coup possible',
        detail: `${nameAtSeat(room, event.seat)} passe la main`,
        seat: event.seat,
        tone: 'neutral',
      };
    case 'game-end':
      return {
        id: nextId(),
        text: `${nameAtSeat(room, event.winner)} gagne la partie`,
        detail: null,
        seat: event.winner,
        tone: 'good',
      };
    case 'dice-rolled':
    case 'pawn-out':
    case 'pawn-moved':
      return null;
  }
}
