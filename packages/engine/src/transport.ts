/**
 * Le cadrage des messages du canal temps réel.
 *
 * Socket.IO apportait ce cadrage sans qu'on y pense : un nom d'évènement, une
 * charge utile, et un accusé corrélé à la demande. Il ne tourne pas sur un
 * Worker, alors que le WebSocket natif existe dans tous les hébergements
 * envisageables — y compris ceux qui n'imposent aucune durée maximale à une
 * connexion, ce qui est toute la raison de ce fichier : une partie de petits
 * chevaux à quatre dépasse allègrement les 300 s d'une invocation de fonction.
 *
 * Trois cadres suffisent à toute la conversation de Lutom :
 *
 * - `req` — le client demande, et attend une réponse ;
 * - `ack` — le serveur répond à une demande précise, par son numéro ;
 * - `ev`  — le serveur pousse (`sync`, `notice`), sans qu'on lui ait rien
 *   demandé.
 *
 * **Tout ce qui traverse ces fonctions vient du réseau.** On ne fait donc
 * jamais confiance à la forme reçue : le décodage rend `null` plutôt que de
 * laisser passer un objet à moitié valide.
 */

import type { Ack } from './protocol.js';

/** Une demande du client, qui attend un accusé portant le même numéro. */
export interface RequestFrame {
  t: 'req';
  /** Numéro de corrélation, croissant et propre à une connexion. */
  id: number;
  e: string;
  d: unknown;
}

/** La réponse du serveur à une demande. */
export interface AckFrame {
  t: 'ack';
  id: number;
  r: Ack<unknown>;
}

/**
 * Les seuls messages que le serveur pousse de lui-même.
 *
 * La liste est fermée et vérifiée au décodage : le protocole en compte deux
 * (`ServerToClientEvents`), et accepter un troisième nom reviendrait à laisser
 * un serveur mal réglé — ou hostile — réveiller un auditeur qui n'existe pas.
 */
export const SERVER_EVENTS = ['sync', 'notice'] as const;

export type ServerEventName = (typeof SERVER_EVENTS)[number];

/** Un message poussé par le serveur. */
export interface EventFrame {
  t: 'ev';
  e: ServerEventName;
  d: unknown;
}

export type ClientFrame = RequestFrame;
export type ServerFrame = AckFrame | EventFrame;

/**
 * Taille maximale d'un message, en octets.
 *
 * Un cadre plus gros est rejeté **avant analyse** : refuser après avoir
 * parcouru dix mégaoctets de JSON, c'est offrir la dépense à l'attaquant. La
 * valeur reprend celle que Socket.IO tenait déjà (`maxHttpBufferSize`) : aucun
 * message légitime de Lutom ne dépasse quelques centaines d'octets.
 */
export const MAX_FRAME_BYTES = 16 * 1024;

export function encodeFrame(frame: ClientFrame | ServerFrame): string {
  return JSON.stringify(frame);
}

/** Un objet, et rien d'autre : ni tableau, ni `null`. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Un numéro de corrélation utilisable : entier, fini, positif. */
function isCorrelation(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isServerEvent(value: unknown): value is ServerEventName {
  return typeof value === 'string' && (SERVER_EVENTS as readonly string[]).includes(value);
}

/** Le JSON d'un message reçu, ou `null` si l'on n'en veut pas. */
function parse(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string') return null;
  if (raw.length > MAX_FRAME_BYTES) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

/** La forme d'un accusé, vérifiée avant d'être crue. */
function isAck(value: unknown): value is Ack<unknown> {
  if (!isRecord(value)) return false;
  if (value.ok === true) return true;
  return value.ok === false && typeof value.error === 'string';
}

export function decodeClientFrame(raw: unknown): ClientFrame | null {
  const frame = parse(raw);
  if (!frame || frame.t !== 'req') return null;
  if (!isCorrelation(frame.id) || !isName(frame.e)) return null;
  return { t: 'req', id: frame.id, e: frame.e, d: frame.d };
}

export function decodeServerFrame(raw: unknown): ServerFrame | null {
  const frame = parse(raw);
  if (!frame) return null;

  if (frame.t === 'ack') {
    if (!isCorrelation(frame.id) || !isAck(frame.r)) return null;
    return { t: 'ack', id: frame.id, r: frame.r };
  }

  if (frame.t === 'ev') {
    if (!isServerEvent(frame.e)) return null;
    return { t: 'ev', e: frame.e, d: frame.d };
  }

  return null;
}
