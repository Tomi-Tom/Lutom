/**
 * Le canal temps réel, côté client.
 *
 * Reprend ce que Socket.IO rendait invisible : corréler une réponse à sa
 * demande, prévenir qui écoute, et se rouvrir tout seul après une coupure. Le
 * WebSocket natif, lui, existe partout — y compris là où aucune durée maximale
 * n'est imposée à une connexion, ce qui est la seule raison de ce chantier.
 *
 * La fabrique de socket et l'horloge sont injectées : le canal se teste ainsi
 * entièrement sans réseau, et ne dépend d'aucun hôte. Le moteur de Lutom n'a le
 * droit de connaître ni le DOM, ni Node, ni le Worker.
 */

import type { Ack } from './protocol.js';
import { decodeServerFrame, encodeFrame } from './transport.js';

/**
 * Ce que le canal attend d'une horloge.
 *
 * Les minuteries sont décrites ici et lues sur l'objet global **au moment de
 * s'en servir** — jamais capturées au chargement du module, sans quoi une
 * horloge simulée installée plus tard (`vi.useFakeTimers`) resterait sans
 * effet.
 */
export type TimerHandle = unknown;

export interface Timers {
  set: (run: () => void, delay: number) => TimerHandle;
  clear: (handle: TimerHandle) => void;
}

interface TimerHost {
  setTimeout?: (run: () => void, delay: number) => TimerHandle;
  clearTimeout?: (handle: TimerHandle) => void;
}

/** L'horloge de l'hôte, quelle qu'elle soit : navigateur, Node ou Worker. */
export const hostTimers: Timers = {
  set: (run, delay) => (globalThis as TimerHost).setTimeout?.(run, delay),
  clear: (handle) => {
    (globalThis as TimerHost).clearTimeout?.(handle);
  },
};

/** Ce que le canal attend d'un WebSocket, et rien de plus. */
export interface SocketLike {
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
}

/** Au-delà, on considère que le serveur ne répondra plus. */
export const ACK_TIMEOUT_MS = 8_000;

/**
 * Intervalle entre deux battements applicatifs.
 *
 * Le `WebSocket` du navigateur peut mettre plusieurs dizaines de secondes
 * à remarquer seul une coupure silencieuse (mesuré : 25,7 s, alors qu'un
 * robot remplace le joueur à 15 s côté serveur — `STAND_IN_DELAY_MS` dans
 * `server/src/rooms.ts`). Le pire cas de ce battement est `HEARTBEAT_MS +
 * ACK_TIMEOUT_MS` ≈ 11 s : moins que 15 s, et très en dessous des 25,7 s
 * mesurés.
 */
export const HEARTBEAT_MS = 3_000;

/**
 * Silence au-delà duquel le **serveur** tient un client pour disparu.
 *
 * Un portable qui se met en veille, un Wi-Fi qui tombe sans fermeture TCP :
 * la socket reste ouverte côté serveur, le siège reste « connecté » et aucun
 * remplaçant ne joue. Trois battements manqués (`HEARTBEAT_MS`) et un peu de
 * marge suffisent à trancher. Le serveur ne surveille qu'un client qui a déjà
 * battu au moins une fois : un client plus ancien, muet, n'est jamais coupé
 * pour son silence.
 */
export const SERVER_SILENCE_MS = 10_000;

/**
 * Attente entre deux tentatives de reconnexion.
 *
 * On double à chaque échec, jusqu'à un plafond : une coupure d'une heure ne
 * doit pas produire des milliers de tentatives, et une coupure d'une seconde ne
 * doit pas se faire attendre. Le retour d'un joueur est un chemin nominal de
 * Lutom — son siège l'attend, et un robot joue à sa place en attendant (R72).
 */
const RETRY_MIN_MS = 500;
const RETRY_MAX_MS = 10_000;

/**
 * Un refus du serveur, par opposition à un silence.
 *
 * La différence n'est pas cosmétique : un refus a fait l'aller-retour, donc la
 * liaison est vivante ; un silence ne prouve rien d'autre que le silence. Le
 * battement en dépend (`beat`), et lui seul — partout ailleurs, un refus reste
 * une `Error` comme une autre, attrapée par les mêmes `catch`.
 */
export class RefusDuServeur extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RefusDuServeur';
  }
}

interface Pending {
  resolve: (value: never) => void;
  reject: (reason: Error) => void;
  timer: TimerHandle;
}

type Listener = (payload: never) => void;

export class Channel {
  private socket: SocketLike | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners = new Map<string, Set<Listener>>();
  private retryMs = RETRY_MIN_MS;
  private retryTimer: TimerHandle | null = null;
  private stopped = false;
  private heartbeatTimer: TimerHandle | null = null;

  /** Vrai entre l'ouverture effective et la coupure. */
  connected = false;

  constructor(
    private readonly open: () => SocketLike,
    private readonly timers: Timers = hostTimers,
  ) {
    this.connectSocket();
  }

  // ── écoute ─────────────────────────────────────────────────────────────

  on(event: string, handler: (payload: never) => void): void {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(handler);
    this.listeners.set(event, set);
  }

  off(event: string, handler: (payload: never) => void): void {
    this.listeners.get(event)?.delete(handler);
  }

  private emit(event: string, payload?: unknown): void {
    for (const handler of this.listeners.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  }

  // ── demandes ───────────────────────────────────────────────────────────

  /**
   * Émet une demande et attend l'accusé du serveur.
   *
   * Rejette dans trois cas, et il faut les trois : refus métier, silence
   * prolongé, et coupure de la connexion. Sans le troisième, le verrou d'action
   * du client (`runOnce`) resterait tenu jusqu'au délai de garde à chaque
   * reconnexion, et le dé refuserait de repartir.
   */
  request<T>(event: string, payload: unknown): Promise<T> {
    const socket = this.socket;
    if (!socket || !this.connected) {
      return Promise.reject(new Error('Pas de connexion au serveur'));
    }

    const id = this.nextId;
    this.nextId += 1;

    return new Promise<T>((resolve, reject) => {
      const timer = this.timers.set(() => {
        this.pending.delete(id);
        reject(new Error('Le serveur ne répond pas'));
      }, ACK_TIMEOUT_MS);

      this.pending.set(id, { resolve: resolve as (value: never) => void, reject, timer });
      socket.send(encodeFrame({ t: 'req', id, e: event, d: payload }));
    });
  }

  /**
   * Coupe volontairement, sans rouvrir toute seule.
   *
   * Reprend la sémantique de Socket.IO : après `disconnect`, plus aucune
   * tentative tant qu'on n'a pas rappelé `connect`.
   */
  disconnect(): void {
    this.stopped = true;
    if (this.retryTimer !== null) this.timers.clear(this.retryTimer);
    this.retryTimer = null;
    this.stopHeartbeat();
    this.socket?.close();
    this.socket = null;
    this.abortPending('Connexion fermée');
    if (this.connected) {
      this.connected = false;
      this.emit('disconnect');
    }
  }

  /** Rouvre après une coupure demandée, et réarme les reconnexions. */
  connect(): void {
    if (this.socket !== null) return;
    this.stopped = false;
    this.retryMs = RETRY_MIN_MS;
    this.connectSocket();
  }

  /** Ferme pour de bon : aucune reconnexion ne sera tentée. */
  close(): void {
    this.disconnect();
  }

  // ── plomberie ──────────────────────────────────────────────────────────

  private connectSocket(): void {
    if (this.stopped) return;
    const socket = this.open();
    this.socket = socket;
    // Une fermeture tardive de CETTE socket (par ex. après que le battement
    // l'a déjà jugée morte et qu'une nouvelle a pris sa place) ne doit pas
    // rejouer la fermeture sur la connexion courante.
    const isCurrent = (): boolean => this.socket === socket;

    socket.onopen = () => {
      if (!isCurrent()) return;
      this.connected = true;
      this.retryMs = RETRY_MIN_MS;
      this.emit('connect');
      this.startHeartbeat();
    };

    socket.onmessage = (event) => {
      if (!isCurrent()) return;
      this.receive(event.data);
    };

    socket.onclose = () => {
      if (!isCurrent()) return;
      this.handleClose();
    };

    socket.onerror = () => {
      // Rien à faire : la fermeture suit, et c'est elle qui décide.
    };
  }

  /** Bascule en coupé, qu'elle vienne du navigateur ou d'un battement resté sans réponse. */
  private handleClose(): void {
    const wasConnected = this.connected;
    this.connected = false;
    this.socket = null;
    this.stopHeartbeat();
    // Ce qui était en vol décrit une réponse qui n'arrivera jamais.
    this.abortPending('Connexion perdue');
    if (wasConnected) this.emit('disconnect');
    this.scheduleRetry();
  }

  /**
   * Battement applicatif : tant que la connexion tient, on demande un
   * accusé toutes les `HEARTBEAT_MS`. Un silence de `ACK_TIMEOUT_MS` (le
   * délai déjà tenu par `request`) vaut coupure — on ne laisse pas le
   * système en décider tout seul, quand il met 25 s à s'en apercevoir.
   */
  private startHeartbeat(): void {
    this.heartbeatTimer = this.timers.set(() => this.beat(), HEARTBEAT_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) this.timers.clear(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private beat(): void {
    if (!this.connected) return;
    this.request<null>('ping', {}).then(
      () => this.startHeartbeat(),
      (cause: unknown) => {
        // Un refus est une réponse : elle est revenue, donc la liaison tient,
        // et le battement a fait exactement son office. Un serveur plus ancien
        // que le client (« Demande inconnue ») ou un bridage passager doivent
        // laisser la table en place, pas la faire tomber — mesuré en
        // production le 14 septembre 2026, où ce rejet refermait la socket
        // toutes les trois secondes et perdait la table à chaque reconnexion.
        if (cause instanceof RefusDuServeur) {
          this.startHeartbeat();
          return;
        }
        this.socket?.close();
        this.handleClose();
      },
    );
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer !== null) return;
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
    this.retryTimer = this.timers.set(() => {
      this.retryTimer = null;
      this.connectSocket();
    }, wait);
  }

  private receive(raw: unknown): void {
    const frame = decodeServerFrame(raw);
    // Un message illisible est ignoré : il ne doit ni casser la partie en
    // cours, ni faire tomber la connexion sur laquelle elle repose.
    if (!frame) return;

    if (frame.t === 'ev') {
      this.emit(frame.e, frame.d);
      return;
    }

    const waiting = this.pending.get(frame.id);
    if (!waiting) return;
    this.pending.delete(frame.id);
    this.timers.clear(waiting.timer);
    settle(waiting, frame.r);
  }

  private abortPending(reason: string): void {
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const entry of waiting) {
      this.timers.clear(entry.timer);
      entry.reject(new Error(reason));
    }
  }
}

/** Résout ou rejette, en conservant le message que le serveur a écrit. */
function settle(waiting: Pending, result: Ack<unknown>): void {
  if (result.ok) waiting.resolve(result.data as never);
  else waiting.reject(new RefusDuServeur(result.error));
}
