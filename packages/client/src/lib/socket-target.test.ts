/**
 * Où le client va chercher le canal temps réel.
 *
 * C'est la seule chose qui change entre le développement et la production —
 * d'où des fonctions pures, décidées au build et testables sans monter le
 * moindre socket.
 */

import { describe, expect, it } from 'vitest';

import { CHANNEL_PATH } from '@lutom/engine';

import { channelBase } from './socket-target.js';

describe('hôte du salon', () => {
  it('reste sur la même origine quand rien n’est configuré (Vite relaie /ws)', () => {
    expect(channelBase({}, 'http://localhost:5174')).toBe('http://localhost:5174');
  });

  it('vise le Worker quand on lui en donne l’adresse', () => {
    expect(
      channelBase({ VITE_CHANNEL_URL: 'https://lutom.example.workers.dev' }, 'https://ludotom.tombp.fr'),
    ).toBe('https://lutom.example.workers.dev');
  });

  it('ignore une valeur vide comme si elle était absente', () => {
    expect(channelBase({ VITE_CHANNEL_URL: '   ' }, 'http://localhost:5174')).toBe('http://localhost:5174');
  });

  it('ignore une valeur qui n’est pas du texte', () => {
    expect(channelBase({ VITE_CHANNEL_URL: 42 }, 'http://localhost:5174')).toBe('http://localhost:5174');
  });
});

describe('adresse absolue du canal', () => {
  it('convertit le schéma en WebSocket et colle le chemin du canal', async () => {
    const { channelUrl } = await import('./socket-target.js');
    expect(channelUrl('https://lutom.example.workers.dev')).toBe(
      `wss://lutom.example.workers.dev${CHANNEL_PATH}`,
    );
    expect(channelUrl('http://127.0.0.1:8787')).toBe(`ws://127.0.0.1:8787${CHANNEL_PATH}`);
  });

  it('jette tout chemin déjà présent dans l’adresse', async () => {
    const { channelUrl } = await import('./socket-target.js');
    // Même trahison par une autre porte : une adresse configurée avec le chemin
    // de la fonction ne doit pas survivre jusqu'au WebSocket.
    expect(channelUrl('https://lutom.example.workers.dev/api/socket')).toBe(
      `wss://lutom.example.workers.dev${CHANNEL_PATH}`,
    );
  });

  it('force `wss` quand la page est servie en https, même si l’adresse dit http', async () => {
    const { channelUrl } = await import('./socket-target.js');
    // Le cas qui a éteint la production : la variable de déploiement était en
    // `http://`, le navigateur a refusé d'ouvrir un canal en clair depuis une
    // page sûre, et l'exception a empêché l'application de monter. Une valeur
    // fausse dans l'environnement ne doit pas pouvoir faire ça.
    expect(channelUrl('http://lutom.example.workers.dev', CHANNEL_PATH, true)).toBe(
      `wss://lutom.example.workers.dev${CHANNEL_PATH}`,
    );
  });

  it('laisse `ws` au développement local, où la page n’est pas sûre', async () => {
    const { channelUrl } = await import('./socket-target.js');
    expect(channelUrl('http://127.0.0.1:8787', CHANNEL_PATH, false)).toBe(
      `ws://127.0.0.1:8787${CHANNEL_PATH}`,
    );
  });
});
