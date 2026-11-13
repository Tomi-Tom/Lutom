/**
 * Battement de cœur côté serveur (audit des règles, constat 8).
 *
 * Un client qui bat le cœur puis se tait est fermé ; un client qui n'a jamais
 * battu ne l'est jamais pour son silence. Le dernier test passe par le vrai
 * câblage et le vrai gestionnaire, comme dans le Worker.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { encodeFrame, HEARTBEAT_MS, SERVER_SILENCE_MS, type SyncPayload } from '@lutom/engine';

import { ChannelIO, SILENCE_SWEEP_MS } from './channel-io.js';
import { STAND_IN_DELAY_MS } from './rooms.js';
import { wireGame, type MinimalIO } from './wire.js';

interface FakeTransport {
  sent: string[];
  closed: boolean;
  send: (data: string) => void;
  close: () => void;
}

function transport(): FakeTransport {
  const t: FakeTransport = {
    sent: [],
    closed: false,
    send: (data) => t.sent.push(data),
    close: () => {
      t.closed = true;
    },
  };
  return t;
}

let nextId = 1;
function request(event: string, data: unknown = {}): string {
  nextId += 1;
  return encodeFrame({ t: 'req', id: nextId, e: event, d: data });
}

describe('ChannelIO — silence d’un client', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ferme un client qui battait et se tait, et prévient le câblage', () => {
    vi.useFakeTimers();
    const io = new ChannelIO();
    let bye = 0;
    io.on('connection', (socket) => {
      socket.on('ping', (_payload, ack) => ack({ ok: true, data: null }));
      socket.on('disconnect', () => {
        bye += 1;
      });
    });
    const t = transport();
    const session = io.attach(t, '1.2.3.4');
    session.receive(request('ping'));
    vi.advanceTimersByTime(SERVER_SILENCE_MS - 1_000);
    expect(t.closed).toBe(false);
    vi.advanceTimersByTime(1_000 + SILENCE_SWEEP_MS + 10);
    expect(t.closed).toBe(true);
    expect(bye).toBe(1);
    expect(io.clientsCount).toBe(0);
  });

  it('garde un client qui bat toutes les 3 s', () => {
    vi.useFakeTimers();
    const io = new ChannelIO();
    io.on('connection', (socket) => {
      socket.on('ping', (_payload, ack) => ack({ ok: true, data: null }));
    });
    const t = transport();
    const session = io.attach(t, '1.2.3.4');
    for (let beat = 0; beat < 40; beat += 1) {
      session.receive(request('ping'));
      vi.advanceTimersByTime(HEARTBEAT_MS);
    }
    expect(t.closed).toBe(false);
    expect(io.clientsCount).toBe(1);
  });

  it('ne ferme jamais un ancien client qui ne bat pas', () => {
    vi.useFakeTimers();
    const io = new ChannelIO();
    io.on('connection', () => undefined);
    const quiet = transport();
    io.attach(quiet, '1.2.3.4');
    // Un autre client, lui, bat : la ronde tourne, mais épargne le muet.
    const loud = transport();
    const session = io.attach(loud, '5.6.7.8');
    for (let beat = 0; beat < 20; beat += 1) {
      session.receive(request('ping'));
      vi.advanceTimersByTime(HEARTBEAT_MS);
    }
    expect(quiet.closed).toBe(false);
    expect(loud.closed).toBe(false);
  });
});

describe('Worker / serveur — joueur disparu sans fermeture TCP', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('le siège passe absent seul, puis un remplaçant prend la main', () => {
    vi.useFakeTimers();
    process.env.LUTOM_BOT_DELAY_MS = '10';
    const io = new ChannelIO();
    const wired = wireGame(io as unknown as MinimalIO);
    const tom = transport();
    const max = transport();
    const a = io.attach(tom, '1.1.1.1');
    const b = io.attach(max, '2.2.2.2');
    const syncs = (t: FakeTransport): SyncPayload[] =>
      t.sent
        .map((raw) => JSON.parse(raw) as { t: string; e?: string; d?: unknown; r?: { data?: { code?: string } } })
        .filter((frame) => frame.t === 'ev' && frame.e === 'sync')
        .map((frame) => frame.d as SyncPayload);

    a.receive(request('room:create', { name: 'Tom' }));
    const code = syncs(tom).at(-1)!.room.code;
    b.receive(request('room:join', { code, name: 'Max' }));
    a.receive(request('room:start', {}));
    a.receive(request('ping'));
    b.receive(request('ping'));

    // Tom continue de battre ; Max disparaît (veille, Wi-Fi coupé).
    for (let t = 0; t < SERVER_SILENCE_MS + 2 * SILENCE_SWEEP_MS; t += HEARTBEAT_MS) {
      a.receive(request('ping'));
      vi.advanceTimersByTime(HEARTBEAT_MS);
    }
    expect(max.closed).toBe(true);
    const absent = syncs(tom).at(-1)!.room.players.find((p) => p.name === 'Max')!;
    expect(absent.connected).toBe(false);

    for (let t = 0; t < STAND_IN_DELAY_MS + 2 * HEARTBEAT_MS; t += HEARTBEAT_MS) {
      a.receive(request('ping'));
      vi.advanceTimersByTime(HEARTBEAT_MS);
    }
    const replaced = syncs(tom).at(-1)!.room.players.find((p) => p.name === 'Max')!;
    expect(replaced.standIn).toBe(true);
    wired.stop();
    delete process.env.LUTOM_BOT_DELAY_MS;
  });
});
