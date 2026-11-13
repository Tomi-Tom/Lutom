/**
 * Une façade minimale compatible Socket.IO, posée sur le canal natif.
 *
 * ## Pourquoi une façade plutôt qu'un portage
 *
 * Socket.IO ne tourne pas sur un Worker, et c'est la seule chose qui empêche de
 * sortir le socket des fonctions — où une connexion n'est plafonnée à 300 s que
 * parce qu'elle vit dans une invocation. Mais réécrire l'aiguillage du jeu,
 * c'est onze occasions de se tromper sur un évènement, un accusé ou un siège.
 *
 * On imite donc la petite part de Socket.IO que ce serveur utilise réellement —
 * `io.on('connection')`, `socket.on(event, (payload, ack) => …)`,
 * `io.to(cible).emit(…)` — et `wire.ts` est réutilisé **tel quel**. Ce qui
 * n'est pas imité n'existe pas ici : ni salles automatiques, ni espaces de
 * noms, ni repli en long-polling.
 *
 * ## Ce qu'il faut savoir
 *
 * `io.to(x)` accepte indifféremment un identifiant de connexion ou un nom de
 * salle, comme Socket.IO : chaque connexion est membre d'une salle portant son
 * propre identifiant. C'est ce qui permet à `io.to(socketId).emit(…)` — la
 * seule forme qu'emploie Lutom, qui diffuse siège par siège — de fonctionner
 * sans que l'appelant ait à savoir lequel des deux il tient.
 *
 * La façade ignore le transport sous elle : elle ne connaît que `send` et
 * `close`. C'est ce qui lui permet de servir aussi bien derrière un serveur
 * Node (paquet `ws`) que dans un Durable Object (`WebSocketPair`).
 */

import { randomUUID } from 'node:crypto';

import {
  decodeClientFrame,
  encodeFrame,
  hostTimers,
  SERVER_SILENCE_MS,
  type Ack,
  type TimerHandle,
  type Timers,
} from '@lutom/engine';

/** Fréquence de la ronde qui ferme les connexions muettes. */
export const SILENCE_SWEEP_MS = 2_000;

/** Horloge et minuteries de la façade, injectables pour les tests. */
export interface ChannelIOOptions {
  now?: () => number;
  timers?: Timers;
}

/** Ce que la façade attend d'une connexion, et rien de plus. */
export interface ChannelSocket {
  send: (data: string) => void;
  close: () => void;
}

/** De quoi piloter une connexion attachée. */
export interface ChannelSession {
  id: string;
  receive: (raw: unknown) => void;
  close: () => void;
}

type Ack1 = (result: Ack<unknown>) => void;
type Handler = (payload: never, ack: Ack1) => void;

/** Ce que le câblage existant croit manipuler. */
export interface ShimSocket {
  id: string;
  handshake: { address: string; headers: Record<string, unknown> };
  on: (event: string, handler: Handler) => void;
  emit: (event: string, payload?: unknown) => void;
  join: (room: string) => void;
  leave: (room: string) => void;
  disconnect: () => void;
}

interface Live {
  transport: ChannelSocket;
  socket: ShimSocket;
  handlers: Map<string, Handler>;
  rooms: Set<string>;
  /** Heure du dernier cadre reçu de ce client. */
  lastSeen: number;
  /** Le client bat le cœur (`ping`) : son silence veut dire coupure. */
  beating: boolean;
}

export class ChannelIO {
  private connection: ((socket: ShimSocket) => void) | null = null;
  private readonly live = new Map<string, Live>();
  private readonly rooms = new Map<string, Set<string>>();
  private readonly now: () => number;
  private readonly timers: Timers;
  private sweepTimer: TimerHandle | null = null;

  /**
   * Seuls `close` et `error` libéraient un siège : un réseau tombé sans
   * fermeture TCP laissait le joueur « présent », sans remplaçant, et chacun
   * de ses tours coûtait toute l'échéance aux autres (audit des règles,
   * constat 8). Un client qui bat le cœur (`ping` toutes les 3 s) et se tait
   * {@link SERVER_SILENCE_MS} est fermé ici : le câblage le marque absent,
   * comme pour une vraie coupure, et le remplaçant prend la main 15 s plus
   * tard. Un client qui n'a jamais battu n'est jamais fermé pour son silence.
   */
  constructor(options: ChannelIOOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.timers = options.timers ?? hostTimers;
  }

  /** Le seul évènement de serveur qu'on imite. */
  on(event: 'connection', handler: (socket: ShimSocket) => void): void {
    if (event === 'connection') this.connection = handler;
  }

  /**
   * Une cible d'émission : une connexion, ou une salle.
   *
   * On essaie d'abord l'identifiant de connexion, comme Socket.IO, pour que
   * `io.to(socketId)` marche sans rien savoir de plus.
   */
  to(target: string): { emit: (event: string, payload?: unknown) => void } {
    return {
      emit: (event, payload) => {
        const direct = this.live.get(target);
        if (direct) {
          this.push(direct, event, payload);
          return;
        }
        for (const id of this.rooms.get(target) ?? []) {
          const member = this.live.get(id);
          if (member) this.push(member, event, payload);
        }
      },
    };
  }

  /** Le nombre de connexions ouvertes, pour les sondes de diagnostic. */
  get clientsCount(): number {
    return this.live.size;
  }

  attach(
    transport: ChannelSocket,
    address: string,
    headers: Record<string, unknown> = {},
  ): ChannelSession {
    const id = randomUUID();
    const handlers = new Map<string, Handler>();
    const rooms = new Set<string>([id]);
    this.rooms.set(id, new Set([id]));

    const socket: ShimSocket = {
      id,
      handshake: { address, headers },
      on: (event, handler) => {
        handlers.set(event, handler);
      },
      emit: (event, payload) => {
        const self = this.live.get(id);
        if (self) this.push(self, event, payload);
      },
      join: (room) => {
        rooms.add(room);
        const set = this.rooms.get(room) ?? new Set<string>();
        set.add(id);
        this.rooms.set(room, set);
      },
      leave: (room) => {
        rooms.delete(room);
        this.dropFromRoom(id, room);
      },
      disconnect: () => {
        this.detach(id);
        transport.close();
      },
    };

    const entry: Live = { transport, socket, handlers, rooms, lastSeen: this.now(), beating: false };
    this.live.set(id, entry);
    this.connection?.(socket);

    return {
      id,
      receive: (raw) => {
        this.receive(id, raw);
      },
      close: () => {
        this.detach(id);
      },
    };
  }

  // ── plomberie ──────────────────────────────────────────────────────────

  private push(entry: Live, event: string, payload: unknown): void {
    // Le cadrage n'accepte que les noms du contrat : un évènement inventé
    // serait de toute façon refusé au décodage, et vaut mieux ici qu'à l'autre
    // bout, où il se traduirait par un écran muet.
    entry.transport.send(
      encodeFrame({ t: 'ev', e: event as 'sync' | 'notice', d: payload }),
    );
  }

  private receive(id: string, raw: unknown): void {
    const entry = this.live.get(id);
    if (!entry) return;

    entry.lastSeen = this.now();
    const frame = decodeClientFrame(raw);
    if (frame?.e === 'ping' && !entry.beating) {
      entry.beating = true;
      this.startSweep();
    }
    // Un cadre illisible est ignoré : couper la connexion pour un octet de
    // travers ferait boucler un client déjà en peine.
    if (!frame) return;

    const handler = entry.handlers.get(frame.e);
    const reply: Ack1 = (result) => {
      entry.transport.send(encodeFrame({ t: 'ack', id: frame.id, r: result }));
    };

    if (!handler) {
      reply({ ok: false, error: 'Demande inconnue' });
      return;
    }

    try {
      handler(frame.d as never, reply);
    } catch (error) {
      // Le câblage attrape déjà ses erreurs métier (`handle`) ; ce filet ne
      // sert qu'à ce qu'une exception imprévue n'abatte pas la connexion, et
      // avec elle la partie des trois autres joueurs.
      console.error('Demande en échec', frame.e, error);
      reply({ ok: false, error: 'Une erreur inattendue est survenue' });
    }
  }

  /**
   * Ronde des silences. Elle ne tourne que tant qu'un client bat le cœur :
   * un serveur sans joueur, ou avec d'anciens clients seulement, ne réveille
   * personne pour rien.
   */
  private startSweep(): void {
    if (this.sweepTimer !== null) return;
    const sweep = (): void => {
      this.sweepTimer = null;
      const now = this.now();
      let beating = 0;
      for (const [id, entry] of [...this.live]) {
        if (!entry.beating) continue;
        if (now - entry.lastSeen > SERVER_SILENCE_MS) {
          this.detach(id);
          try {
            entry.transport.close();
          } catch {
            /* déjà fermée */
          }
        } else {
          beating += 1;
        }
      }
      if (beating > 0) this.sweepTimer = this.timers.set(sweep, SILENCE_SWEEP_MS);
    };
    this.sweepTimer = this.timers.set(sweep, SILENCE_SWEEP_MS);
  }

  private dropFromRoom(id: string, room: string): void {
    const set = this.rooms.get(room);
    if (!set) return;
    set.delete(id);
    if (set.size === 0) this.rooms.delete(room);
  }

  private detach(id: string): void {
    const entry = this.live.get(id);
    if (!entry) return;
    this.live.delete(id);
    for (const room of entry.rooms) this.dropFromRoom(id, room);

    // Prévenu en dernier : le gestionnaire va diffuser aux sièges restants, et
    // cette connexion ne doit plus en faire partie.
    const bye = entry.handlers.get('disconnect');
    try {
      bye?.(undefined as never, () => undefined);
    } catch (error) {
      console.error('Fermeture mal refermée', error);
    }
  }
}
