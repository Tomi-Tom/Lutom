/**
 * Où le client va chercher le canal temps réel.
 *
 * Trois hébergements, trois réponses, et c'est la seule chose qui change quand
 * on déplace le serveur — d'où une fonction pure, décidée au build et testable
 * sans monter le moindre socket.
 */

import { describe, expect, it } from 'vitest';

import { CHANNEL_PATH, SOCKET_PATH_FUNCTIONS, SOCKET_PATH_STANDALONE } from '@lutom/engine';

import { socketTarget } from './socket-target.js';

describe('cible du canal temps réel', () => {
  it('reste sur la même origine quand rien n’est configuré', () => {
    expect(socketTarget({})).toEqual({ url: undefined, path: SOCKET_PATH_STANDALONE });
  });

  it('suit le chemin imposé par un hébergement en fonctions', () => {
    expect(socketTarget({ VITE_SOCKET_PATH: SOCKET_PATH_FUNCTIONS })).toEqual({
      url: undefined,
      path: SOCKET_PATH_FUNCTIONS,
    });
  });

  it('vise un serveur séparé quand on lui en donne l’adresse', () => {
    expect(socketTarget({ VITE_CHANNEL_URL: 'https://lutom.example.workers.dev' })).toEqual({
      url: 'https://lutom.example.workers.dev',
      // Une adresse séparée veut dire canal natif : son chemin, pas celui de
      // Socket.IO, sinon on frapperait à une porte qui n'existe pas.
      path: CHANNEL_PATH,
    });
  });

  it('ignore le chemin de Socket.IO dès qu’une adresse est donnée', () => {
    // C'est le piège, et il a déjà coûté une production dans un jeu voisin :
    // `VITE_SOCKET_PATH` dit où vit Socket.IO **sur la même origine**, et c'est
    // le `buildCommand` de `vercel.json` qui pose `/api/socket`. Cette valeur
    // n'a rien à dire sur un autre hôte : la laisser écraser le chemin du canal
    // envoyait le client frapper une porte que le Worker ne sert pas, et la
    // connexion ne s'ouvrait jamais. La valeur exacte est écrite ici pour que
    // le jour où `vercel.json` la repose, ce test tombe avant la production.
    expect(
      socketTarget({
        VITE_CHANNEL_URL: 'https://lutom.example.workers.dev',
        VITE_SOCKET_PATH: '/api/socket',
      }),
    ).toEqual({ url: 'https://lutom.example.workers.dev', path: CHANNEL_PATH });
  });

  it('retire la barre finale, qui ferait doubler le séparateur', () => {
    expect(socketTarget({ VITE_CHANNEL_URL: 'https://lutom.example.workers.dev/' }).url).toBe(
      'https://lutom.example.workers.dev',
    );
  });

  it('ignore une valeur vide comme si elle était absente', () => {
    expect(socketTarget({ VITE_CHANNEL_URL: '', VITE_SOCKET_PATH: '   ' })).toEqual({
      url: undefined,
      path: SOCKET_PATH_STANDALONE,
    });
  });

  it('ignore une valeur qui n’est pas du texte', () => {
    expect(socketTarget({ VITE_CHANNEL_URL: 42, VITE_SOCKET_PATH: null })).toEqual({
      url: undefined,
      path: SOCKET_PATH_STANDALONE,
    });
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
