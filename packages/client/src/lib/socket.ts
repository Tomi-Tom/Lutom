/**
 * La connexion au salon, et le seul endroit du client qui lui parle.
 *
 * Un WebSocket natif, enveloppé par le canal du moteur (accusés corrélés,
 * délai de garde, reconnexion). L'adresse est décidée par `socket-target.ts`.
 */

import {
  Channel,
  CHANNEL_PATH,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketLike,
} from '@lutom/engine';

import { channelBase, channelUrl } from './socket-target.js';

/**
 * Adapte le `WebSocket` du navigateur à ce que le canal attend.
 *
 * Les signatures ne coïncident pas tout à fait — le navigateur passe un
 * évènement là où le canal n'attend rien — et la charge utile arrive parfois
 * autrement qu'en texte. Quelques lignes suffisent à réconcilier les deux, et
 * le moteur reste ainsi ignorant du DOM.
 */
function adapt(url: string): SocketLike {
  const raw = new WebSocket(url);
  const like: SocketLike = {
    send: (data) => {
      raw.send(data);
    },
    close: () => {
      raw.close();
    },
    onopen: null,
    onclose: null,
    onmessage: null,
    onerror: null,
  };
  raw.onopen = () => like.onopen?.();
  raw.onclose = () => like.onclose?.();
  raw.onerror = () => like.onerror?.();
  raw.onmessage = (event: MessageEvent) => {
    like.onmessage?.({ data: String(event.data) });
  };
  return like;
}

/**
 * Le canal. La fabrique est rappelée à chaque reconnexion : c'est elle qui
 * ouvre un WebSocket neuf, et le canal se charge d'espacer les tentatives.
 */
const channel = new Channel(() =>
  adapt(
    channelUrl(
      channelBase(import.meta.env as Record<string, unknown>, globalThis.location.origin),
      CHANNEL_PATH,
      // Lu à chaque ouverture, et non figé au chargement : c'est la seule
      // chose de cette adresse qui dépende d'où la page est servie.
      globalThis.location?.protocol === 'https:',
    ),
  ),
);

/** Ce que le serveur pousse, plus les deux évènements de la liaison. */
type Listeners = ServerToClientEvents & { connect: () => void; disconnect: () => void };

/** La surface que l'application écoute : typée par le protocole. */
export interface GameConnection {
  readonly connected: boolean;
  on: <E extends keyof Listeners>(event: E, handler: Listeners[E]) => void;
  off: <E extends keyof Listeners>(event: E, handler: Listeners[E]) => void;
}

export const socket: GameConnection = channel;

type Events = ClientToServerEvents;

/**
 * Émet un évènement et attend l'accusé du serveur ; rejette sur refus métier,
 * sur silence prolongé, et quand la connexion tombe — sans cela, le verrou
 * d'action resterait tenu et le dé refuserait de repartir.
 */
export function request<E extends keyof Events, T>(
  event: E,
  payload: Parameters<Events[E]>[0],
): Promise<T> {
  return channel.request<T>(event, payload);
}
