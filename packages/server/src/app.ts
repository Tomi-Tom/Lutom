/**
 * Assemblage du serveur : HTTP (client statique le cas échéant) + Socket.IO.
 *
 * Rien n'écoute ici. `index.ts` ouvre un port pour le développement et pour un
 * hébergement classique ; `api/socket.ts` exporte le même serveur pour une
 * plateforme qui gère elle-même l'écoute. Le montage est donc identique dans
 * les deux cas, ce qui évite qu'un chemin ne soit testé que d'un côté.
 *
 * L'aiguillage du jeu, lui, n'est plus ici : il vit dans `wire.ts`, d'où le
 * Durable Object le reprend tel quel. Ce fichier ne décide plus que du
 * transport.
 */

import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';
import { Server } from 'socket.io';

import {
  MAX_FRAME_BYTES,
  socketPathFor,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@lutom/engine';

import { ChannelIO } from './channel-io.js';
import { wireGame, type MinimalIO } from './wire.js';
import { mountChannel } from './ws-node.js';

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
    maxHttpBufferSize: MAX_FRAME_BYTES,
  });

  wireGame(io as unknown as MinimalIO);

  // Le canal natif, à côté de Socket.IO et non à sa place, et **éteint par
  // défaut**. Les deux transports ont chacun leur gestionnaire, donc leurs
  // tables : une table ouverte sur l'un est invisible depuis l'autre. Tant que
  // la bascule n'est pas faite, on ne l'allume que sur demande explicite — les
  // sondes de bout en bout, en premier lieu.
  if (process.env.LUTOM_NATIVE_CHANNEL === '1') {
    const channel = new ChannelIO();
    wireGame(channel as unknown as MinimalIO);
    mountChannel(httpServer, channel);
  }

  return httpServer;
}
