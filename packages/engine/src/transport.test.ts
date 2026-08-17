/**
 * Le cadrage des messages, dans les deux sens.
 *
 * C'est la seule pièce du moteur qui touche des octets venus du réseau : tout
 * ce qui entre ici est hostile jusqu'à preuve du contraire. Les tests portent
 * donc autant sur ce qui doit être refusé que sur ce qui doit passer.
 */

import { describe, expect, it } from 'vitest';

import {
  decodeClientFrame,
  decodeServerFrame,
  encodeFrame,
  MAX_FRAME_BYTES,
} from './transport.js';

describe('aller-retour', () => {
  it('conserve une demande', () => {
    const frame = { t: 'req', id: 7, e: 'game:move', d: { pawn: 2 } } as const;
    expect(decodeClientFrame(encodeFrame(frame))).toEqual(frame);
  });

  it('conserve un accusé favorable', () => {
    const frame = { t: 'ack', id: 7, r: { ok: true, data: { code: 'ABCD' } } } as const;
    expect(decodeServerFrame(encodeFrame(frame))).toEqual(frame);
  });

  it('conserve un accusé de refus', () => {
    const frame = { t: 'ack', id: 8, r: { ok: false, error: 'Cette table est complète' } } as const;
    expect(decodeServerFrame(encodeFrame(frame))).toEqual(frame);
  });

  it('conserve un état poussé par le serveur', () => {
    const frame = { t: 'ev', e: 'sync', d: { room: null, game: null } } as const;
    expect(decodeServerFrame(encodeFrame(frame))).toEqual(frame);
  });

  it('conserve un avis poussé par le serveur', () => {
    const frame = { t: 'ev', e: 'notice', d: { message: 'Bonjour', tone: 'info' } } as const;
    expect(decodeServerFrame(encodeFrame(frame))).toEqual(frame);
  });

  it('accepte un numéro de corrélation qui a beaucoup servi', () => {
    // Une partie à quatre dure : le compteur monte, et rien ne doit casser
    // quand il dépasse le millier de demandes d'une même connexion.
    const frame = { t: 'req', id: 100_000, e: 'game:roll', d: {} } as const;
    expect(decodeClientFrame(encodeFrame(frame))?.id).toBe(100_000);
  });
});

describe('ce qui doit être refusé', () => {
  it('refuse ce qui n’est pas du JSON', () => {
    expect(decodeClientFrame('{')).toBeNull();
    expect(decodeServerFrame('pas du json')).toBeNull();
  });

  it('refuse ce qui n’est pas une chaîne', () => {
    expect(decodeClientFrame(42)).toBeNull();
    expect(decodeClientFrame(null)).toBeNull();
    // Déjà décodé : le cadrage ne travaille que sur du texte reçu du fil.
    expect(decodeClientFrame({ t: 'req', id: 1, e: 'x', d: null })).toBeNull();
  });

  it('refuse un tableau, qui n’est pas un cadre', () => {
    expect(decodeClientFrame('[]')).toBeNull();
    expect(decodeServerFrame('null')).toBeNull();
  });

  it('refuse un cadre trop gros, sans même l’analyser', () => {
    const huge = JSON.stringify({ t: 'req', id: 1, e: 'x', d: 'a'.repeat(MAX_FRAME_BYTES) });
    expect(decodeClientFrame(huge)).toBeNull();
  });

  it('refuse une demande sans numéro utilisable', () => {
    expect(decodeClientFrame('{"t":"req","e":"x","d":null}')).toBeNull();
    expect(decodeClientFrame('{"t":"req","id":"7","e":"x","d":null}')).toBeNull();
    expect(decodeClientFrame('{"t":"req","id":1.5,"e":"x","d":null}')).toBeNull();
    expect(decodeClientFrame('{"t":"req","id":-1,"e":"x","d":null}')).toBeNull();
  });

  it('refuse une demande sans nom d’évènement', () => {
    expect(decodeClientFrame('{"t":"req","id":1,"d":null}')).toBeNull();
    expect(decodeClientFrame('{"t":"req","id":1,"e":"","d":null}')).toBeNull();
  });

  it('refuse un type de cadre inconnu', () => {
    expect(decodeClientFrame('{"t":"coucou","id":1,"e":"x","d":null}')).toBeNull();
    expect(decodeServerFrame('{"t":"coucou"}')).toBeNull();
  });

  it('refuse un évènement serveur hors du contrat', () => {
    // `ServerToClientEvents` n'en compte que deux : accepter un troisième nom
    // reviendrait à laisser n'importe quoi réveiller un auditeur du client.
    expect(decodeServerFrame('{"t":"ev","e":"autre","d":null}')).toBeNull();
    expect(decodeServerFrame('{"t":"ev","d":null}')).toBeNull();
  });

  it('refuse un accusé mal formé', () => {
    expect(decodeServerFrame('{"t":"ack","id":1}')).toBeNull();
    expect(decodeServerFrame('{"t":"ack","id":1,"r":{"ok":"oui"}}')).toBeNull();
    // Un refus sans message laisserait l'écran muet sur la raison.
    expect(decodeServerFrame('{"t":"ack","id":1,"r":{"ok":false}}')).toBeNull();
  });

  it('ne confond pas les deux sens', () => {
    const request = encodeFrame({ t: 'req', id: 1, e: 'room:start', d: null });
    expect(decodeServerFrame(request)).toBeNull();
    const event = encodeFrame({ t: 'ev', e: 'sync', d: null });
    expect(decodeClientFrame(event)).toBeNull();
  });
});
