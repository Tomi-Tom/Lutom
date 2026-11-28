/**
 * Le câblage du jeu, indépendant du transport.
 *
 * Le même code sert le salon Node local et le Durable Object : ce qui suit ne
 * connaît de son serveur que trois gestes — écouter les connexions, écouter un
 * évènement, émettre vers une cible. C'est ce qui permet de déplacer le salon
 * dans un Durable Object, où aucune connexion n'est bornée dans le temps, sans
 * réécrire un seul aiguillage : un aiguillage réécrit, c'est une occasion de se
 * tromper sur un évènement, un accusé ou un siège.
 */

import type { Ack, ClientToServerEvents, ServerToClientEvents } from '@lutom/engine';

import { RoomError, RoomManager, type RoomManagerConfig, type RoomStore } from './rooms.js';

/** Ce que le client peut envoyer, plus la coupure. */
type Listeners = ClientToServerEvents & { disconnect: () => void };

type Emit = <E extends keyof ServerToClientEvents>(
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
) => void;

/** Une connexion, du point de vue du câblage. */
export interface GameSocket {
  readonly id: string;
  handshake: { address: string; headers: Record<string, unknown> };
  on: <E extends keyof Listeners>(event: E, handler: Listeners[E]) => void;
}

/**
 * Le serveur, tel que ce câblage le voit : la petite part d'une API de type
 * Socket.IO réellement utilisée. `ChannelIO` la pose sur le canal natif,
 * aussi bien sous Node que dans le Durable Object.
 */
export interface MinimalIO {
  on: (event: 'connection', handler: (socket: GameSocket) => void) => void;
  to: (target: string) => { emit: Emit };
}

/** Ce qu'un hôte tient une fois le jeu câblé. */
export interface Wired {
  manager: RoomManager;
  /** Nombre de tables ouvertes, pour les sondes de diagnostic. */
  size: () => number;
  stop: () => void;
}

export interface WireOptions extends Partial<RoomManagerConfig> {
  /**
   * Où les tables survivent à un redémarrage. Absent, elles ne vivent qu'en
   * mémoire — c'est le comportement historique, et il suffit à un processus
   * qu'on ne redéploie pas en pleine partie.
   */
  store?: RoomStore;
}

export function wireGame(io: MinimalIO, options: WireOptions = {}): Wired {
  const { store, ...config } = options;

  const manager = new RoomManager(
    {
      toSocket: (socketId, payload) => {
        io.to(socketId).emit('sync', payload);
      },
      notice: (socketId, message, tone) => {
        io.to(socketId).emit('notice', { message, tone });
      },
    },
    // Lutom se joue de 2 à 4 : le nombre de joueurs n'est pas une constante du
    // code mais un réglage de la table.
    { minPlayers: 2, maxPlayers: 4, ...config },
    store,
  );

  /** Enveloppe commune : toute erreur métier revient au client via l'accusé. */
  function handle<T>(ack: ((result: Ack<T>) => void) | undefined, run: () => T): void {
    try {
      const data = run();
      ack?.({ ok: true, data });
    } catch (error) {
      const message =
        error instanceof RoomError ? error.message : 'Une erreur inattendue est survenue';
      if (!(error instanceof RoomError)) console.error(error);
      ack?.({ ok: false, error: message });
    }
  }

  /**
   * Ce qui identifie durablement l'auteur d'une requête. Derrière un proxy,
   * l'adresse du socket est celle du proxy : c'est l'en-tête de transfert qui
   * porte le client. Sert uniquement à brider les rafales.
   */
  function originOf(socket: {
    id: string;
    handshake: { address: string; headers: Record<string, unknown> };
  }): string {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (typeof first === 'string' && first.length > 0) return first.split(',')[0]!.trim();
    return socket.handshake.address || socket.id;
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      handle(ack, () =>
        manager.createRoom(socket.id, payload?.name, payload?.options, originOf(socket)),
      );
    });

    socket.on('room:join', (payload, ack) => {
      handle(ack, () =>
        manager.joinRoom(socket.id, payload?.code, payload?.name, payload?.token, originOf(socket)),
      );
    });

    socket.on('room:seat', (payload, ack) => {
      handle(ack, () => {
        manager.setSeat(socket.id, payload?.seat);
        return null;
      });
    });

    socket.on('room:add-bot', (payload, ack) => {
      handle(ack, () => {
        manager.addBot(socket.id, payload?.seat);
        return null;
      });
    });

    socket.on('room:remove-bot', (payload, ack) => {
      handle(ack, () => {
        manager.removeBot(socket.id, payload?.seat);
        return null;
      });
    });

    socket.on('room:options', (payload, ack) => {
      handle(ack, () => {
        manager.setOptions(socket.id, payload?.options);
        return null;
      });
    });

    socket.on('room:start', (_payload, ack) => {
      handle(ack, () => {
        manager.startGame(socket.id);
        return null;
      });
    });

    socket.on('room:rematch', (_payload, ack) => {
      handle(ack, () => {
        manager.rematch(socket.id);
        return null;
      });
    });

    socket.on('room:leave', (_payload, ack) => {
      handle(ack, () => {
        manager.leave(socket.id);
        return null;
      });
    });

    // Les deux seules actions de jeu : le dé est tiré par le serveur, le coup
    // est validé par le moteur (R21, R25).
    socket.on('game:roll', (_payload, ack) => {
      handle(ack, () => {
        manager.roll(socket.id);
        return null;
      });
    });

    socket.on('game:move', (payload, ack) => {
      handle(ack, () => {
        manager.move(socket.id, payload?.pawn);
        return null;
      });
    });

    socket.on('ping', (_payload, ack) => {
      handle(ack, () => null);
    });

    socket.on('disconnect', () => {
      manager.disconnect(socket.id);
    });
  });

  return {
    manager,
    size: () => manager.size(),
    stop: () => {
      manager.stop();
    },
  };
}
