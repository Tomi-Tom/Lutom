/**
 * Contrat réseau entre le client et le serveur.
 *
 * Le moteur ne connaît que la partie ; tout ce qui touche à la table, au
 * transport et aux accusés de réception vit ici. Un seul fichier décrit les
 * deux sens de la conversation : impossible d'ajouter un évènement d'un côté
 * sans que l'autre cesse de compiler.
 *
 * Ce fichier vit dans le moteur plutôt que dans le serveur pour une raison
 * simple : le client en a besoin autant que lui, et c'est le seul paquet que
 * les deux partagent déjà. Le chemin du canal existe ainsi en un exemplaire
 * unique, et `protocol.test.ts` vérifie qu'il s'accorde avec `vercel.json`,
 * `api/socket.ts` et le proxy de développement.
 */

import type { GameEvent, RoomOptions } from './types.js';
import type { GameView } from './views.js';

/**
 * Chemin du canal Socket.IO en hébergement classique.
 *
 * Valeur par défaut de Socket.IO : le client n'a rien à configurer, et le proxy
 * de développement de Vite la reprend telle quelle.
 */
export const SOCKET_PATH_STANDALONE = '/socket.io';

/**
 * Chemin du canal en hébergement par fonctions (Vercel).
 *
 * La plateforme ne route vers la fonction que les requêtes adressées à sa
 * propre route : le canal doit vivre dessous, sinon rien n'arrive. La valeur
 * est imposée par l'emplacement du fichier `api/socket.ts`.
 */
export const SOCKET_PATH_FUNCTIONS = '/api/socket';

/**
 * Chemin du canal WebSocket natif.
 *
 * Distinct de celui de Socket.IO pour que les deux transports cohabitent le
 * temps de la bascule. **Ce chemin est celui du canal et rien ne peut
 * l'écraser** : `VITE_SOCKET_PATH` décrit où vit Socket.IO sur la même origine
 * — c'est le `buildCommand` de `vercel.json` qui le pose — et n'a donc rien à
 * dire sur un hôte séparé. Un jeu voisin a payé cette confusion en production,
 * sous la forme d'un client qui frappait une porte que le Worker ne sert pas.
 */
export const CHANNEL_PATH = '/ws';

/**
 * Chemin effectif du canal, déduit de l'environnement.
 *
 * On passe l'environnement en argument plutôt que de lire `process.env` : la
 * fonction reste utilisable depuis un bundle client, et testable sans toucher
 * aux variables du processus.
 */
export function socketPathFor(env: { VERCEL?: string | undefined }): string {
  return env.VERCEL ? SOCKET_PATH_FUNCTIONS : SOCKET_PATH_STANDALONE;
}

/** Réponse d'un accusé de réception : soit la donnée, soit un message d'erreur. */
export type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

export type RoomStatus = 'lobby' | 'playing' | 'finished';

/** Ce que la table sait d'un joueur, et qui peut être diffusé à tous. */
export interface PlayerInfo {
  /** Identifiant public. Le jeton de reconnexion, lui, ne sort jamais. */
  id: string;
  name: string;
  /** Siège, donc ordre de jeu : les sièges occupés sont toujours 0..n-1. */
  seat: number;
  connected: boolean;
  isHost: boolean;
  /** Place tenue par un robot en titre, installé par l'hôte. */
  isBot: boolean;
  /** Robot qui joue temporairement à la place d'un joueur déconnecté. */
  standIn: boolean;
}

export interface RoomView {
  code: string;
  status: RoomStatus;
  /** Options figées au démarrage ; modifiables par l'hôte tant qu'on est au salon. */
  options: RoomOptions;
  hostId: string;
  minPlayers: number;
  maxPlayers: number;
  players: PlayerInfo[];
  /** Horodatage serveur de fin du tour courant, `null` hors partie. */
  turnDeadline: number | null;
  turnDurationMs: number;
}

/**
 * Charge utile de `sync`, unique message d'état du serveur vers le client.
 *
 * `serverNow` est la référence de temps : les échéances (`turnDeadline`) sont
 * exprimées dans l'horloge du serveur, et le client n'a aucune raison d'avoir
 * la même. En comparant `turnDeadline` à `serverNow` plutôt qu'à son propre
 * `Date.now()`, il affiche un compte à rebours juste même si sa machine est
 * décalée de plusieurs minutes.
 */
export interface SyncPayload {
  room: RoomView;
  /** Vue du destinataire sur la partie, `null` tant qu'aucune partie ne court. */
  game: GameView | null;
  /** Évènements produits par la dernière action : le client les anime. */
  events: GameEvent[];
  serverNow: number;
}

export interface NoticePayload {
  message: string;
  tone: 'info' | 'error';
}

/** Ce qu'un client reçoit en entrant à une table : sa place et son jeton. */
export interface JoinResult {
  code: string;
  playerId: string;
  /** Secret de reconnexion. Ne doit jamais transiter vers un autre joueur. */
  token: string;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { name: string; options?: unknown },
    ack: (result: Ack<JoinResult>) => void,
  ) => void;
  'room:join': (
    payload: { code: string; name: string; token?: string },
    ack: (result: Ack<JoinResult>) => void,
  ) => void;
  'room:seat': (payload: { seat: number }, ack: (result: Ack<null>) => void) => void;
  'room:add-bot': (payload: { seat: number }, ack: (result: Ack<null>) => void) => void;
  'room:remove-bot': (payload: { seat: number }, ack: (result: Ack<null>) => void) => void;
  'room:options': (payload: { options: unknown }, ack: (result: Ack<null>) => void) => void;
  'room:start': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  'room:rematch': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  'room:leave': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  /** Lancer le dé. Le serveur seul tire la valeur (R25). */
  'game:roll': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  /** Déplacer un cheval du nombre exact du dé déjà lancé. */
  'game:move': (payload: { pawn: number }, ack: (result: Ack<null>) => void) => void;
  /** Battement d'application : aucun effet, sert seulement à borner la détection de coupure. */
  'ping': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
}

export interface ServerToClientEvents {
  sync: (payload: SyncPayload) => void;
  notice: (payload: NoticePayload) => void;
}
