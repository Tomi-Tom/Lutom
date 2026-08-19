/**
 * La connexion au serveur, et le seul endroit du client qui lui parle.
 *
 * Deux transports coexistent le temps de la bascule, et c'est la configuration
 * du build qui tranche :
 *
 * - **sans `VITE_CHANNEL_URL`** : Socket.IO sur la même origine, c'est-à-dire
 *   le développement derrière le proxy de Vite, ou l'hébergement Vercel où le
 *   canal vit sous la route d'une fonction — et où une connexion est donc
 *   coupée au bout de trois cents secondes, en pleine partie ;
 * - **avec `VITE_CHANNEL_URL`** : le canal WebSocket nu vers le Durable Object,
 *   qui n'a pas d'invocation et donc **aucun plafond de durée**.
 *
 * Le reste de l'application ne voit pas la différence : `socket` expose la même
 * surface dans les deux cas (`on`, `off`, `connected`), et `request` la même
 * promesse. C'est ce qui permet de basculer sans toucher un seul écran, et donc
 * sans risquer les sièges de robots ni la reprise par jeton.
 *
 * Un piège déjà payé, et qu'on ne repaie pas : `socket.emit` détaché de sa
 * socket échoue silencieusement à chaque appel, parce qu'il lit `this._opts`.
 * On le lie donc systématiquement.
 */

import { io, type Socket } from 'socket.io-client';

import {
  Channel,
  type Ack,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketLike,
} from '@lutom/engine';

import { channelUrl, socketTarget } from './socket-target.js';

export type LutomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Où joindre le canal : décidé une fois, au chargement du module.
 *
 * `socketTarget` est pure et testée à part — notamment sur le fait qu'une
 * adresse séparée impose le chemin du canal, et que rien ne peut l'écraser.
 */
const target = socketTarget(import.meta.env as Record<string, unknown>);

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
 * Le canal natif, ou rien.
 *
 * La fabrique est rappelée à chaque reconnexion : c'est elle qui ouvre un
 * WebSocket neuf, et le canal se charge d'espacer les tentatives.
 */
const native =
  target.url === undefined
    ? null
    : new Channel(() =>
        adapt(
          channelUrl(
            target.url as string,
            target.path,
            // Lu à chaque ouverture, et non figé au chargement : c'est la seule
            // chose de cette adresse qui dépende d'où la page est servie.
            globalThis.location?.protocol === 'https:',
          ),
        ),
      );

/**
 * Socket.IO, tant qu'il sert. Muet dès que le canal natif prend la main.
 *
 * Sans barre finale, l'adresse reste exactement celle de la route hébergée ; et
 * `websocket` seul, car le repli en long-polling ne survit pas à un hébergement
 * sans état partagé entre deux requêtes.
 */
const legacy: LutomSocket | null =
  native === null
    ? io({
        path: target.path,
        addTrailingSlash: false,
        autoConnect: true,
        transports: ['websocket'],
      })
    : null;

/**
 * La connexion, quel que soit le transport.
 *
 * Les deux offrent la même surface à l'application — `on`, `off`, `connected` —
 * et c'est ce qui permet à `App.tsx` de ne rien savoir de tout ceci.
 */
export const socket = (native ?? legacy) as unknown as LutomSocket;

type Events = ClientToServerEvents;

/** Au-delà, on considère que le serveur ne répondra plus. */
export const ACK_TIMEOUT_MS = 8_000;

/**
 * Émet un évènement et attend l'accusé du serveur ; rejette sur refus métier.
 *
 * Un accusé qui n'arrive jamais — serveur arrêté, réseau coupé — doit rejeter
 * lui aussi, sinon un bouton reste bloqué sans que rien ne l'explique. Le canal
 * natif tient déjà cette garde, et rejette en plus quand la connexion tombe :
 * sans cela, le verrou d'action resterait tenu et le dé refuserait de repartir.
 */
export function request<E extends keyof Events, T>(
  event: E,
  payload: Parameters<Events[E]>[0],
): Promise<T> {
  if (native !== null) return native.request<T>(event as string, payload);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Le serveur ne répond pas')), ACK_TIMEOUT_MS);
    // La liaison au receveur est indispensable : `emit` lit `this._opts`, et une
    // méthode détachée de sa socket échoue sur chaque appel.
    const wire = legacy as LutomSocket;
    const emit = wire.emit.bind(wire) as (
      name: E,
      data: unknown,
      ack: (result: Ack<T>) => void,
    ) => void;
    emit(event, payload, (result) => {
      clearTimeout(timer);
      if (result.ok) resolve(result.data);
      else reject(new Error(result.error));
    });
  });
}
