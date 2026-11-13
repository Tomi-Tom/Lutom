/**
 * Un onglet n'a droit qu'à un petit nombre d'`AudioContext` : Lutom n'en ouvre
 * qu'un, celui du cadre commun, et seulement au premier geste. Ici l'arcade
 * est la vraie ; seul le constructeur du navigateur est remplacé par un
 * compteur.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

let crees = 0;

class ContexteCompte {
  state = 'running';
  currentTime = 0;
  destination = {};
  constructor() {
    crees += 1;
  }
  resume() {
    return Promise.resolve();
  }
  createGain() {
    const param = { value: 0, setTargetAtTime: () => param, setValueAtTime: () => param };
    return { gain: param, connect: () => undefined };
  }
  decodeAudioData() {
    return Promise.reject(new Error('pas de décodage ici'));
  }
}

describe('un seul contexte audio, ouvert au premier geste', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('rien avant le geste ; un seul contexte ensuite, bouton de son compris', async () => {
    crees = 0;
    vi.stubGlobal('AudioContext', ContexteCompte);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('hors ligne')));
    vi.resetModules();
    const sons = await import('./bruitages.js');
    const arcade = await import('@tombp/arcade');

    const retirer = sons.armerPremierGeste();
    expect(crees).toBe(0);
    expect(arcade.contexte()).toBeNull();

    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('keydown'));
    // Le bouton de son de l'arcade, de son côté, déverrouille aussi.
    arcade.deverrouiller();
    sons.eveillerSons();

    expect(crees).toBe(1);
    expect(arcade.contexte()).toBeInstanceOf(ContexteCompte);
    retirer();
  });
});
