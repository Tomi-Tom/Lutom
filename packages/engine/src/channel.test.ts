/**
 * Le canal côté client : corréler les accusés, survivre aux coupures.
 *
 * C'est la pièce que Socket.IO fournissait et qu'il faut désormais tenir
 * soi-même. Deux comportements comptent plus que tous les autres :
 *
 * - **une demande obtient sa réponse, et pas celle du voisin** — lancer le dé
 *   puis déplacer un cheval sont deux demandes rapprochées, et voir leurs
 *   accusés échangés ferait bouger le mauvais cheval ;
 * - **une coupure ne laisse aucune demande en vol** — le client tient un verrou
 *   d'action (`runOnce`), et une promesse jamais résolue le garderait fermé
 *   pour le reste de la partie, sans rien dire.
 *
 * La fabrique de socket est injectée : ces tests n'ouvrent aucune connexion.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACK_TIMEOUT_MS, Channel, HEARTBEAT_MS, type SocketLike } from './channel.js';
import { decodeClientFrame, encodeFrame } from './transport.js';

/** Un WebSocket de laboratoire, piloté à la main. */
class FakeSocket implements SocketLike {
  static last: FakeSocket | null = null;
  static opened = 0;

  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;

  readonly sent: string[] = [];
  closed = false;

  constructor() {
    FakeSocket.last = this;
    FakeSocket.opened += 1;
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  /** Le serveur accepte la connexion. */
  open(): void {
    this.onopen?.();
  }

  /** Le serveur envoie un message. */
  receive(frame: unknown): void {
    this.onmessage?.({ data: encodeFrame(frame as never) });
  }

  /** La connexion tombe. */
  drop(): void {
    this.closed = true;
    this.onclose?.();
  }

  /** La dernière demande émise, décodée. */
  lastRequest(): { id: number; e: string; d: unknown } {
    const frame = decodeClientFrame(this.sent.at(-1));
    if (!frame) throw new Error('aucune demande lisible');
    return frame;
  }
}

let channel: Channel;

function connect(): FakeSocket {
  const socket = FakeSocket.last;
  if (!socket) throw new Error('aucune socket ouverte');
  socket.open();
  return socket;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.last = null;
  FakeSocket.opened = 0;
  channel = new Channel(() => new FakeSocket());
});

afterEach(() => {
  channel.close();
  vi.useRealTimers();
});

describe('la connexion', () => {
  it('s’annonce ouverte et prévient qui écoute', () => {
    const seen: string[] = [];
    channel.on('connect', () => seen.push('connect'));
    expect(channel.connected).toBe(false);

    connect();

    expect(channel.connected).toBe(true);
    expect(seen).toEqual(['connect']);
  });

  it('se rouvre toute seule après une coupure', () => {
    connect();
    expect(FakeSocket.opened).toBe(1);

    FakeSocket.last?.drop();
    expect(channel.connected).toBe(false);

    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.opened).toBeGreaterThan(1);
  });

  it('espace ses tentatives au lieu de marteler le serveur', () => {
    connect();
    FakeSocket.last?.drop();

    vi.advanceTimersByTime(1);
    const immediat = FakeSocket.opened;
    vi.advanceTimersByTime(30_000);
    const apres = FakeSocket.opened;

    // Quelques tentatives en trente secondes, pas des centaines.
    expect(apres - immediat).toBeLessThan(12);
    expect(apres).toBeGreaterThan(immediat);
  });

  it('ne prévient plus un auditeur retiré', () => {
    const seen: string[] = [];
    const handler = (): void => void seen.push('connect');
    channel.on('connect', handler);
    channel.off('connect', handler);
    connect();
    expect(seen).toEqual([]);
  });
});

describe('les demandes', () => {
  const ignore = (): undefined => undefined;

  it('numérote chaque demande', () => {
    const socket = connect();
    void channel.request('game:roll', {}).catch(ignore);
    const first = socket.lastRequest().id;
    void channel.request('game:move', { pawn: 0 }).catch(ignore);
    expect(socket.lastRequest().id).not.toBe(first);
  });

  it('rend la donnée quand le serveur accepte', async () => {
    const socket = connect();
    const promise = channel.request<{ code: string }>('room:create', { name: 'Alice' });
    const { id } = socket.lastRequest();

    socket.receive({ t: 'ack', id, r: { ok: true, data: { code: 'ABCD' } } });

    await expect(promise).resolves.toEqual({ code: 'ABCD' });
  });

  it('rejette avec le message du serveur quand il refuse', async () => {
    const socket = connect();
    const promise = channel.request('room:start', {});
    const { id } = socket.lastRequest();

    socket.receive({ t: 'ack', id, r: { ok: false, error: 'Seul l’hôte peut lancer la partie' } });

    await expect(promise).rejects.toThrow('Seul l’hôte peut lancer la partie');
  });

  it('ne confond jamais deux réponses', async () => {
    const socket = connect();
    const first = channel.request<string>('game:roll', {});
    const idOne = socket.lastRequest().id;
    const second = channel.request<string>('game:move', { pawn: 1 });
    const idTwo = socket.lastRequest().id;

    // Le serveur répond dans le désordre, ce qu'il a le droit de faire.
    socket.receive({ t: 'ack', id: idTwo, r: { ok: true, data: 'deux' } });
    socket.receive({ t: 'ack', id: idOne, r: { ok: true, data: 'un' } });

    await expect(first).resolves.toBe('un');
    await expect(second).resolves.toBe('deux');
  });

  it('ignore un accusé qui ne correspond à rien', async () => {
    const socket = connect();
    const promise = channel.request<string>('game:roll', {});
    const { id } = socket.lastRequest();

    socket.receive({ t: 'ack', id: id + 999, r: { ok: true, data: 'perdu' } });
    socket.receive({ t: 'ack', id, r: { ok: true, data: 'bon' } });

    await expect(promise).resolves.toBe('bon');
  });

  it('renonce quand le serveur ne répond jamais', async () => {
    connect();
    const promise = channel.request('game:roll', {});
    const assertion = expect(promise).rejects.toThrow(/ne répond pas/);
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });

  it('rejette ce qui était en vol quand la connexion tombe', async () => {
    const socket = connect();
    const promise = channel.request('game:roll', {});
    const assertion = expect(promise).rejects.toThrow(/connexion/i);
    socket.drop();
    await assertion;
  });

  it('refuse d’émettre tant que rien n’est ouvert', async () => {
    await expect(channel.request('game:roll', {})).rejects.toThrow(/connexion/i);
  });
});

describe('les messages poussés par le serveur', () => {
  it('transmet un état à qui l’écoute', () => {
    const socket = connect();
    const received: unknown[] = [];
    channel.on('sync', (payload) => received.push(payload));

    socket.receive({ t: 'ev', e: 'sync', d: { room: 'ici' } });

    expect(received).toEqual([{ room: 'ici' }]);
  });

  it('transmet un avis à qui l’écoute', () => {
    const socket = connect();
    const received: unknown[] = [];
    channel.on('notice', (payload) => received.push(payload));

    socket.receive({ t: 'ev', e: 'notice', d: { message: 'Un robot prend sa place', tone: 'info' } });

    expect(received).toEqual([{ message: 'Un robot prend sa place', tone: 'info' }]);
  });

  it('ignore un message illisible sans rien casser', () => {
    const socket = connect();
    const received: unknown[] = [];
    channel.on('sync', (payload) => received.push(payload));

    socket.onmessage?.({ data: 'pas du json' });
    socket.receive({ t: 'ev', e: 'sync', d: 'après' });

    expect(received).toEqual(['après']);
  });
});

describe('la coupure demandée', () => {
  it('ferme sans rouvrir toute seule', () => {
    connect();
    expect(FakeSocket.opened).toBe(1);

    channel.disconnect();
    expect(channel.connected).toBe(false);

    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.opened).toBe(1);
  });

  it('rouvre quand on le lui demande', () => {
    connect();
    channel.disconnect();

    channel.connect();
    connect();

    expect(channel.connected).toBe(true);
    expect(FakeSocket.opened).toBe(2);
  });

  it('reprend ses reconnexions après une réouverture', () => {
    connect();
    channel.disconnect();
    channel.connect();
    connect();

    FakeSocket.last?.drop();
    vi.advanceTimersByTime(10_000);
    expect(FakeSocket.opened).toBeGreaterThan(2);
  });
});

describe('battement de connexion', () => {
  // `advanceTimersByTimeAsync` (et non la variante synchrone) : le rejet de
  // `request()` au bout d'`ACK_TIMEOUT_MS` retombe sur `handleClose()` via un
  // `.then()`, donc en microtâche — la variante synchrone du plan n'observait
  // jamais ce microtâche et laissait le test échouer par excès de vitesse,
  // pas par défaut du code.
  it('referme le canal si aucun battement ne répond, sans attendre la coupure système', async () => {
    connect();
    const socket = FakeSocket.last!;
    expect(channel.connected).toBe(true);

    // Le battement part, mais la socket ne répond jamais (silence total,
    // comme une coupure Wi-Fi qui n'envoie aucune trame de fermeture).
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    const heartbeat = socket.lastRequest();
    expect(heartbeat.e).toBe('ping');

    // Le rapport a mesuré 25,7 s avant que `onclose` ne se déclenche tout
    // seul : le battement doit trancher bien avant.
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + ACK_TIMEOUT_MS);
    expect(channel.connected).toBe(false);
  });

  it('un battement qui répond garde la connexion vivante', async () => {
    connect();
    const socket = FakeSocket.last!;

    // Un battement en répète un autre toutes les `HEARTBEAT_MS` : répondre
    // une seule fois ne suffit pas à couvrir la fenêtre de vérification, il
    // faut répondre à chaque battement qui se présente (trois cycles ici,
    // largement de quoi dépasser `HEARTBEAT_MS + ACK_TIMEOUT_MS`).
    for (let cycle = 0; cycle < 3; cycle += 1) {
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
      const { id } = socket.lastRequest();
      socket.receive({ t: 'ack', id, r: { ok: true, data: null } });
    }

    expect(channel.connected).toBe(true);
  });

  it('un battement refusé prouve aussi que la liaison est vivante', async () => {
    connect();
    const socket = FakeSocket.last!;

    // Un serveur peut refuser le battement — plus ancien que le client et
    // ignorant la demande (« Demande inconnue »), ou en train de brider un
    // client trop bavard. Le refus est une **réponse** : elle a fait
    // l'aller-retour, donc la liaison tient. Seul le silence vaut coupure.
    // Constaté en production le 14 septembre 2026 : le salon déployé
    // répondait « Demande inconnue » au battement, le client refermait sa
    // socket toutes les trois secondes, et la table se perdait à chaque
    // reconnexion — le multijoueur en ligne était inutilisable.
    for (let cycle = 0; cycle < 3; cycle += 1) {
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
      const { id } = socket.lastRequest();
      socket.receive({ t: 'ack', id, r: { ok: false, error: 'Demande inconnue' } });
    }

    expect(channel.connected).toBe(true);
    expect(socket.closed).toBe(false);
  });
});
