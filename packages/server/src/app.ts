/**
 * Le salon sur un serveur HTTP Node : `/ws` pour le canal, `/health` pour la
 * santé.
 *
 * Sert au développement (Vite relaie `/ws` jusqu'ici) et aux sondes de bout en
 * bout. En production, c'est le Durable Object qui tient ce rôle, avec la même
 * façade (`ChannelIO`) et le même câblage (`wire.ts`) : le protocole est
 * identique. Les tables vivent ici en mémoire.
 *
 * Rien n'écoute ici : c'est `index.ts` qui ouvre le port.
 */

import { createServer, type Server as HttpServer } from 'node:http';

import { CHANNEL_PATH } from '@lutom/engine';

import { ChannelIO } from './channel-io.js';
import { wireGame, type MinimalIO } from './wire.js';
import { mountChannel } from './ws-node.js';

export function createLutomServer(): HttpServer {
  const httpServer = createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end(`Rien ici. Le salon écoute sur ${CHANNEL_PATH}.`);
  });

  const channel = new ChannelIO();
  wireGame(channel as unknown as MinimalIO);
  mountChannel(httpServer, channel);
  return httpServer;
}
