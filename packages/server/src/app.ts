/**
 * Assemblage du serveur : HTTP (client statique le cas échéant) + Socket.IO.
 *
 * Rien n'écoute ici. `index.ts` ouvre un port pour le développement et pour un
 * hébergement classique ; `api/socket.ts` exporte le même serveur pour une
 * plateforme qui gère elle-même l'écoute. Le montage est donc identique dans
 * les deux cas, ce qui évite qu'un chemin ne soit testé que d'un côté.
 */

import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import { Server } from 'socket.io';

import {
  socketPathFor,
  type Ack,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@lutom/engine';
import { RoomError, RoomManager } from './rooms.js';

const here = dirname(fileURLToPath(import.meta.url));
const clientDist = join(here, '..', '..', 'client', 'dist');

/** Chemin effectif du canal, seule lecture d'environnement du montage. */
export const SOCKET_PATH = socketPathFor(process.env);

export function createLutomServer(): HttpServer {
  const app = express();
  app.get('/health', (_request, response) => {
    response.json({ ok: true });
  });

  // Quand le client buildé est là, le même processus le sert : une seule
  // origine, donc pas de CORS ni de configuration à dupliquer. Sur une
  // plateforme qui sert les fichiers statiques elle-même, ce bloc est inerte.
  if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/.*/, (_request, response) => {
      response.sendFile(join(clientDist, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    path: SOCKET_PATH,
    addTrailingSlash: false,
    cors: { origin: true },
    // Aucun message légitime ne dépasse quelques centaines d'octets : on refuse
    // les charges utiles hors normes avant même de les analyser.
    maxHttpBufferSize: 16 * 1024,
  });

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
    { minPlayers: 2, maxPlayers: 4 },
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

    socket.on('disconnect', () => {
      manager.disconnect(socket.id);
    });
  });

  return httpServer;
}
