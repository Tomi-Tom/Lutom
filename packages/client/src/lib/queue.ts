/**
 * File d'affichage : elle étale dans le temps ce que le serveur envoie d'un bloc.
 *
 * Le serveur est autoritaire et va plus vite que l'oeil. Un seul `sync` peut
 * contenir trois lancers de dé, un trajet de six cases, un rebond, une capture
 * et une fin de partie : appliqué tel quel, tout serait déjà fini avant d'avoir
 * commencé. On découpe donc chaque charge utile en *battements*, joués l'un
 * après l'autre, chacun tenu le temps qu'on le lise.
 *
 * L'affichage a donc un léger retard sur la vérité. C'est exactement ce qu'on
 * veut : rien ne se téléporte. Le dernier battement d'une charge utile recale
 * systématiquement l'affichage sur l'état du serveur — c'est ce qui rend la
 * file auto-réparatrice après une reconnexion ou un évènement manqué.
 */

import { eventHoldsMs, HOME, PACE, STABLE, type SyncPayload, type GameEvent } from '@lutom/engine';

/** Placement d'un cheval dans le repère de sa couleur (-1 écurie, 62 centre). */
export interface PawnPlacement {
  seat: number;
  pawn: number;
  position: number;
}

/**
 * Une étape d'affichage.
 *
 * `event` est l'évènement mis en scène, ou `null` pour le battement de clôture
 * qui recale l'affichage sur l'état du serveur. `move` déplace un cheval à
 * l'écran, `hold` dit combien de temps ce battement reste avant le suivant.
 */
export interface Beat {
  event: GameEvent | null;
  move: PawnPlacement | null;
  hold: number;
  /**
   * Rang de la case dans le trajet d'un `pawn-moved` (0 pour la première) et
   * longueur du trajet. Le son du pas en dépend — il monte d'une case à
   * l'autre — et le rang ne se retrouve pas depuis la position : un rebond
   * repasse deux fois par les mêmes cases.
   */
  step?: { index: number; count: number };
  /**
   * Dernier pas d'un cheval qui mange : la victime, écrasée sous lui à
   * l'arrivée. Le choc se joue sur ce pas, et l'éjection part juste après.
   */
  impact?: { seat: number; pawn: number };
}

/** Arrondi commun : un battement dure au moins un souffle, jamais zéro. */
function scaled(ms: number, tempo: number): number {
  return Math.max(1, Math.round(ms * tempo));
}

/**
 * Découpe les évènements d'un `sync` en battements.
 *
 * Fonction pure : c'est elle qui porte tout le rythme du jeu, donc c'est elle
 * qu'on teste. `tempo` la comprime — on l'abaisse quand le système demande
 * moins de mouvement, sans jamais supprimer d'étape : l'ordre des évènements
 * est une information, pas un effet.
 */
export function expand(payload: SyncPayload, tempo = 1): Beat[] {
  const beats: Beat[] = [];

  // Le tempo vient du moteur (`pacing.ts`) : le serveur compte exactement les
  // mêmes battements pour savoir quand la table a fini de raconter un coup.
  payload.events.forEach((event, index) => {
    const holds = eventHoldsMs(event, index > 0 ? payload.events[index - 1] : undefined).map(
      (ms) => scaled(ms, tempo),
    );
    const hold = holds[holds.length - 1] ?? 1;
    switch (event.type) {
      case 'pawn-out':
        beats.push({ event, move: { seat: event.seat, pawn: event.pawn, position: 0 }, hold });
        break;

      case 'pawn-moved': {
        // Le trajet vient du serveur (D12) : on le rejoue case par case, on ne
        // le recalcule jamais. Un `path` vide ne devrait pas exister, mais un
        // saut direct vaut mieux qu'un cheval qui n'arrive pas.
        const path = event.path.length > 0 ? event.path : [event.to];
        path.forEach((position, step) => {
          beats.push({
            event,
            move: { seat: event.seat, pawn: event.pawn, position },
            hold: holds[step] ?? hold,
            step: { index: step, count: path.length },
          });
        });
        break;
      }

      case 'pawn-captured':
        // Le mangeur est déjà arrivé : le retour à l'écurie se lit ensuite.
        beats.push({
          event,
          move: { seat: event.seat, pawn: event.pawn, position: STABLE },
          hold,
        });
        break;

      case 'pawn-home':
        beats.push({ event, move: { seat: event.seat, pawn: event.pawn, position: HOME }, hold });
        break;

      // Les autres ne déplacent rien : ils occupent l'écran, c'est leur rôle.
      case 'dice-rolled':
      case 'pawn-bounced':
      case 'extra-turn':
      case 'turn-cancelled':
      case 'turn-passed':
      case 'game-end':
        beats.push({ event, move: null, hold });
        break;
    }
  });

  // Une prise se lit d'un seul geste : le mangeur se pose, la victime
  // encaisse le choc sur ce même pas (`PACE.captureImpact`), puis s'en va.
  // Le temps total ne change pas — la pause d'arrivée passe juste après le
  // choc, au début de l'éjection — et le serveur compte toujours la même durée.
  // Avant, la victime restait 220 ms sous le mangeur, décalés de 16 px.
  beats.forEach((beat, index) => {
    const next = beats[index + 1];
    const event = beat.event;
    if (
      event?.type !== 'pawn-moved' ||
      next?.event?.type !== 'pawn-captured' ||
      beat.step === undefined ||
      beat.step.index !== beat.step.count - 1
    ) {
      return;
    }
    const impact = Math.min(beat.hold, scaled(PACE.captureImpact, tempo));
    next.hold += beat.hold - impact;
    beat.hold = impact;
    beat.impact = { seat: next.event.seat, pawn: next.event.pawn };
  });

  beats.push({ event: null, move: null, hold: 0 });
  return beats;
}

/** Ce que la file pilote. Injecté pour rester testable hors de React. */
export interface SyncSink {
  /** Pose l'état serveur : table, partie, horloge. Appelé au début d'une charge utile. */
  applyState: (payload: SyncPayload) => void;
  /** Joue un battement : déplacement affiché, mise en scène de l'évènement. */
  playBeat: (beat: Beat) => void;
  /** Vrai tant que l'affichage n'a pas rattrapé le serveur : on neutralise les actions. */
  setSyncing: (syncing: boolean) => void;
}

/**
 * Planificateur, sous forme de fonction qui rend son propre annulateur.
 *
 * Renvoyer l'annulateur plutôt qu'un identifiant évite d'avoir à nommer le type
 * de poignée de `setTimeout`, qui diffère entre le navigateur et Node.
 */
export type Scheduler = (run: () => void, ms: number) => () => void;

const defaultScheduler: Scheduler = (run, ms) => {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
};

export interface SyncQueueOptions {
  tempo?: number;
  scheduler?: Scheduler;
}

export interface SyncQueue {
  push: (payload: SyncPayload) => void;
  /** Vide la file sans jouer la suite : changement de table, déconnexion. */
  clear: () => void;
  /** Nombre de charges utiles encore en attente, hors celle en cours. */
  pending: () => number;
}

export function createSyncQueue(sink: SyncSink, options: SyncQueueOptions = {}): SyncQueue {
  const tempo = options.tempo ?? 1;
  const schedule = options.scheduler ?? defaultScheduler;

  const payloads: SyncPayload[] = [];
  let beats: Beat[] = [];
  let cancel: (() => void) | null = null;
  let running = false;

  const advance = (): void => {
    cancel = null;
    const beat = beats.shift();
    if (beat !== undefined) {
      sink.playBeat(beat);
      // Plus rien à jouer : on rend la main tout de suite, sans attendre la
      // pose du dernier battement, qui ne masque plus rien.
      if (beats.length === 0 && payloads.length === 0) {
        running = false;
        sink.setSyncing(false);
        return;
      }
      cancel = schedule(advance, beat.hold);
      return;
    }

    const payload = payloads.shift();
    if (payload === undefined) {
      running = false;
      sink.setSyncing(false);
      return;
    }
    sink.applyState(payload);
    beats = expand(payload, tempo);
    advance();
  };

  return {
    push(payload) {
      payloads.push(payload);
      if (running) {
        sink.setSyncing(true);
        return;
      }
      running = true;
      sink.setSyncing(true);
      advance();
    },
    clear() {
      payloads.length = 0;
      beats = [];
      if (cancel) cancel();
      cancel = null;
      running = false;
      sink.setSyncing(false);
    },
    pending() {
      return payloads.length;
    },
  };
}
