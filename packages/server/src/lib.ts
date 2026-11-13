/**
 * Ce que le paquet serveur offre à qui veut l'héberger.
 *
 * Volontairement séparé de `index.ts`, qui lance un processus : un Worker
 * n'ouvre pas de port, il importe ces pièces et les branche à son propre
 * transport. Rien ici ne dépend d'Express, de Socket.IO ni d'un serveur HTTP —
 * c'est la condition pour que le même serveur tienne dans un Durable Object.
 */

export {
  ChannelIO,
  SILENCE_SWEEP_MS,
  type ChannelIOOptions,
  type ChannelSession,
  type ChannelSocket,
  type ShimSocket,
} from './channel-io.js';
export {
  RoomError,
  RoomManager,
  type Emitter,
  type PersistedRoom,
  type RoomManagerConfig,
  type RoomStore,
} from './rooms.js';
export { wireGame, type MinimalIO, type WireOptions, type Wired } from './wire.js';
