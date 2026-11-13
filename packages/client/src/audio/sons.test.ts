/**
 * Un son ne se juge pas dans un test : il se juge à l'oreille, et Tom l'a fait.
 * Ce qu'on vérifie ici, c'est la mécanique autour — quelle prise part, quand,
 * à quelle hauteur, et ce qui se passe quand un fichier manque ou ne se décode
 * pas — avec un faux contexte audio qui note tout ce qu'on lui demande.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HOME, LADDER_START, type GameEvent, type SyncPayload } from '@lutom/engine';

import { createSyncQueue, expand, type Scheduler } from '../lib/queue.js';
import { ANTI_RAFALE_MS, creerBanque, silenceDeTete, type Dependances, type EntreeJournal } from './banque.js';
import { CATALOGUE, type Moment } from './catalogue.js';

interface FauxParam {
  value: number;
  setTargetAtTime: ReturnType<typeof vi.fn>;
  setValueAtTime: ReturnType<typeof vi.fn>;
}

interface FauxSource {
  buffer: FauxTampon | null;
  loop: boolean;
  playbackRate: { value: number };
  onended: (() => void) | null;
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface FauxTampon {
  url: string;
  sampleRate: number;
  length: number;
  getChannelData: () => Float32Array;
}

const texte = (octets: ArrayBuffer): string => new TextDecoder().decode(octets);

/** Un tampon dont l'attaque arrive après `teteS` secondes de silence. */
function tampon(url: string, teteS = 0): FauxTampon {
  const sampleRate = 48_000;
  const donnees = new Float32Array(sampleRate / 2);
  donnees.fill(0.5, Math.round(teteS * sampleRate));
  return { url, sampleRate, length: donnees.length, getChannelData: () => donnees };
}

function fauxContexte(options: { opus?: boolean; teteS?: number } = {}) {
  const sources: FauxSource[] = [];
  const gains: { gain: FauxParam; connect: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    state: 'running',
    currentTime: 10,
    sampleRate: 48_000,
    createBufferSource: () => {
      const source: FauxSource = {
        buffer: null,
        loop: false,
        playbackRate: { value: 1 },
        onended: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(source);
      return source;
    },
    createGain: () => {
      const gain = {
        gain: { value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn() },
        connect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    },
    decodeAudioData: (octets: ArrayBuffer) => {
      const url = texte(octets);
      if (url.endsWith('.ogg') && options.opus === false) {
        return Promise.reject(new DOMException('Opus inconnu', 'EncodingError'));
      }
      return Promise.resolve(tampon(url, options.teteS));
    },
  };
  return { ctx: ctx as unknown as AudioContext, sources, gains };
}

function banqueDeTest(options: { opus?: boolean; teteS?: number; absents?: string[] } = {}) {
  const faux = fauxContexte(options);
  const charges: string[] = [];
  const journal: EntreeJournal[] = [];
  let horloge = 1000;
  let hasard = 0;
  const dep: Dependances = {
    contexte: () => faux.ctx,
    sortie: () => ({}) as AudioNode,
    charger: (url) => {
      charges.push(url);
      if (options.absents?.some((nom) => url.includes(nom))) return Promise.reject(new Error('404'));
      return Promise.resolve(new TextEncoder().encode(url).buffer as ArrayBuffer);
    },
    base: '/sounds/',
    maintenant: () => horloge,
    aleatoire: () => hasard,
    differer: (travail) => travail(),
    journal: (entree) => journal.push(entree),
  };
  return {
    banque: creerBanque(dep),
    faux,
    charges,
    journal,
    avancer: (ms: number) => (horloge += ms),
    hasard: (valeur: number) => (hasard = valeur),
  };
}

const vider = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  await new Promise((fini) => setTimeout(fini, 0));
};

describe('le pack livré', () => {
  // Vitest tourne depuis le paquet client (jsdom donne à `import.meta.url` un schéma http).
  const dossier = `${resolve(process.cwd(), 'public/sounds')}/`;
  const manifeste = JSON.parse(readFileSync(`${dossier}manifeste.json`, 'utf8')) as {
    moments: Record<string, { fichiers: { nom: string; gainDb: number }[] }>;
  };

  it('le catalogue recopie le manifeste, fichier pour fichier, gain pour gain', () => {
    const duManifeste = Object.fromEntries(
      Object.entries(manifeste.moments).map(([moment, fiche]) => [
        moment,
        fiche.fichiers.map((f) => [f.nom, f.gainDb]),
      ]),
    );
    const duCatalogue = Object.fromEntries(
      Object.entries(CATALOGUE).map(([moment, fiche]) => [moment, fiche.fichiers.map(([n, g]) => [n, g])]),
    );
    expect(duCatalogue).toEqual(duManifeste);
  });

  it('chaque son existe en Opus et en AAC, avec ses licences', () => {
    for (const fiche of Object.values(CATALOGUE)) {
      for (const [nom] of fiche.fichiers) {
        expect(existsSync(`${dossier}${nom}.ogg`), `${nom}.ogg`).toBe(true);
        expect(existsSync(`${dossier}${nom}.m4a`), `${nom}.m4a`).toBe(true);
      }
    }
    expect(existsSync(`${dossier}LICENCES.md`)).toBe(true);
  });
});

describe('banque de sons — chargement', () => {
  it('ne charge rien tant que personne ne l’a demandé', () => {
    const { charges } = banqueDeTest();
    expect(charges).toHaveLength(0);
  });

  it('charge le dé et les pas d’abord, et pas l’ambiance (coupée par défaut)', async () => {
    const { banque, charges } = banqueDeTest();
    await banque.precharger();
    const premiers = charges.slice(0, 9).map((url) => url.replace(/^\/sounds\/|(-\d)?\.ogg$/g, ''));
    expect(new Set(premiers)).toEqual(new Set(['de-secoue', 'de-jete', 'pas', 'pion-pose', 'sortie']));
    expect(charges.some((url) => url.includes('ambiance'))).toBe(false);
    expect(charges.every((url) => url.endsWith('.ogg'))).toBe(true);
  });

  it('se rabat sur le .m4a quand l’Opus ne se décode pas (vieux Safari)', async () => {
    const { banque, charges, journal } = banqueDeTest({ opus: false });
    await banque.precharger();
    expect(banque.etat().format).toBe('m4a');
    expect(charges).toContain('/sounds/victoire.m4a');
    expect(charges).not.toContain('/sounds/victoire.ogg');
    expect(banque.jouer('victoire')).toBe('victoire');
    expect(journal[0]?.fichier).toBe('victoire');
  });

  it('un fichier introuvable reste muet sans empêcher les autres', async () => {
    const { banque } = banqueDeTest({ absents: ['escalier'] });
    await banque.precharger();
    expect(banque.jouer('escalier')).toBeNull();
    expect(banque.jouer('arrive')).toBe('arrive');
  });

  it('saute le silence de tête (délai d’amorce de l’AAC)', () => {
    expect(silenceDeTete(tampon('x', 0.045) as unknown as AudioBuffer)).toBeCloseTo(0.043, 3);
    expect(silenceDeTete(tampon('x', 0) as unknown as AudioBuffer)).toBe(0);
  });
});

describe('banque de sons — jeu', () => {
  it('se tait quand le son n’est pas encore prêt, ou le contexte pas ouvert', async () => {
    const { banque, faux } = banqueDeTest();
    expect(banque.jouer('pas')).toBeNull();
    expect(faux.sources).toHaveLength(0);
    await banque.precharger();
    (faux.ctx as unknown as { state: string }).state = 'suspended';
    expect(banque.jouer('pas')).toBeNull();
  });

  it('dé et prise : jamais la même prise deux fois de suite', async () => {
    const { banque, avancer, hasard } = banqueDeTest();
    await banque.precharger();
    for (const moment of ['de-jete', 'de-secoue', 'prise'] as Moment[]) {
      const tirages: string[] = [];
      for (let i = 0; i < 30; i += 1) {
        hasard((i * 0.37) % 1);
        avancer(100);
        tirages.push(banque.jouer(moment)!);
      }
      for (let i = 1; i < tirages.length; i += 1) expect(tirages[i]).not.toBe(tirages[i - 1]);
      expect(new Set(tirages).size).toBe(CATALOGUE[moment].fichiers.length);
    }
  });

  it('anti-rafale : un même moment ne rejoue pas à moins de 40 ms', async () => {
    const { banque, avancer } = banqueDeTest();
    await banque.precharger();
    expect(banque.jouer('pas')).not.toBeNull();
    avancer(ANTI_RAFALE_MS - 1);
    expect(banque.jouer('pas')).toBeNull();
    expect(banque.jouer('pion-pose')).not.toBeNull();
    avancer(1);
    expect(banque.jouer('pas')).not.toBeNull();
  });

  it('une vitesse imposée remplace la variation aléatoire', async () => {
    const { banque, faux, hasard } = banqueDeTest();
    await banque.precharger();
    hasard(0.9);
    banque.jouer('pion-pose', { vitesse: 1.0612 });
    expect(faux.sources.at(-1)!.playbackRate.value).toBe(1.0612);
    banque.jouer('victoire');
    expect(faux.sources.at(-1)!.playbackRate.value).toBe(1);
  });

  it('démarre après le silence de tête, avec le retard demandé', async () => {
    const { banque, faux } = banqueDeTest({ teteS: 0.045 });
    await banque.precharger();
    banque.jouer('boing', { retard: 0.08 });
    const [quand, depuis] = faux.sources.at(-1)!.start.mock.calls[0]!;
    expect(quand).toBeCloseTo(10.08, 6);
    expect(depuis).toBeCloseTo(0.043, 3);
  });

  it('arrêter un moment l’éteint en fondu, après le délai demandé', async () => {
    const { banque, faux } = banqueDeTest();
    await banque.precharger();
    banque.jouer('de-secoue');
    const source = faux.sources.at(-1)!;
    const gain = faux.gains.at(-1)!;
    banque.arreter('de-secoue', 0.2, 0.08);
    expect(gain.gain.setTargetAtTime).toHaveBeenCalledWith(0, 10.2, expect.any(Number));
    expect(source.stop).toHaveBeenCalledWith(expect.closeTo(10.36, 6));
  });

  it('ambiance : chargée seulement quand on la veut, en boucle, à −15 dB', async () => {
    const { banque, faux, charges } = banqueDeTest();
    banque.ambiance(true);
    expect(charges).toHaveLength(0); // pas avant le premier geste
    await banque.precharger();
    expect(charges.at(-1)).toBe('/sounds/ambiance.ogg');
    const boucle = faux.sources.find((source) => source.buffer?.url.includes('ambiance'))!;
    expect(boucle.loop).toBe(true);
    const cible = faux.gains.at(-1)!.gain.setTargetAtTime.mock.calls[0]![0] as number;
    expect(20 * Math.log10(cible)).toBeCloseTo(-15, 3);
    banque.ambiance(false);
    expect(boucle.stop).toHaveBeenCalled();
    expect(banque.etat().ambiance).toBe(false);
  });
});

/*
 * Les déclencheurs, de bout en bout : un `sync` du serveur entre dans la file,
 * un fichier sort du faux contexte. Le cadre commun est remplacé par ce faux
 * contexte.
 */
const faux = vi.hoisted(() => ({
  ctx: null as AudioContext | null,
  sources: [] as { playbackRate: { value: number }; start: ReturnType<typeof vi.fn> }[],
  gains: [] as { gain: FauxParam }[],
}));
vi.mock('@tombp/arcade', () => ({
  contexte: () => faux.ctx,
  bus: () => (faux.ctx ? {} : null),
  deverrouiller: () => faux.ctx,
}));

function charge(events: GameEvent[]): SyncPayload {
  return { events, room: null, game: null, serverNow: 0 } as unknown as SyncPayload;
}

describe('déclencheurs — battements → sons', () => {
  let journal: (EntreeJournal & { horodatage: number })[];

  beforeEach(async () => {
    vi.resetModules();
    const contexte = fauxContexte();
    faux.ctx = contexte.ctx;
    faux.sources = contexte.sources;
    faux.gains = contexte.gains;
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new TextEncoder().encode(url).buffer) }),
    );
    vi.stubGlobal('requestIdleCallback', (travail: () => void) => travail());
    window.__lutomSons = [];
    journal = window.__lutomSons;
    const sons = await import('./bruitages.js');
    sons.eveillerSons();
    (await import('./declencheurs.js')).reglerPlanificateur((son) => son());
    await vider();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.__lutomSons;
  });

  const moments = () => journal.map((entree) => entree.moment);

  /** Joue une charge utile battement par battement, à l'horloge réelle (anti-rafale). */
  async function jouer(events: GameEvent[]): Promise<void> {
    const { sonsDuBattement } = await import('./declencheurs.js');
    for (const beat of expand(charge(events))) {
      sonsDuBattement(beat);
      await new Promise((fini) => setTimeout(fini, ANTI_RAFALE_MS + 2));
    }
  }

  it('un trajet de cinq cases : quatre pas qui montent de 2 %, puis le pion posé', async () => {
    await jouer([{ type: 'pawn-moved', seat: 0, pawn: 0, from: 3, to: 8, path: [4, 5, 6, 7, 8] }]);
    expect(moments()).toEqual(['pas', 'pas', 'pas', 'pas', 'pion-pose']);
    const vitesses = journal.slice(0, 4).map((entree) => entree.vitesse);
    vitesses.forEach((v, i) => expect(v).toBeCloseTo(1.02 ** i, 6));
  });

  it('l’entrée dans l’escalier joue la harpe, une seule fois', async () => {
    const from = LADDER_START - 2;
    await jouer([
      { type: 'pawn-moved', seat: 1, pawn: 2, from, to: from + 5, path: [from + 1, from + 2, from + 3, from + 4, from + 5] },
    ]);
    expect(moments()).toEqual(['pas', 'escalier', 'pas', 'pas', 'pas', 'pion-pose']);
  });

  it('un pion déjà dans l’escalier ne rejoue pas la harpe', async () => {
    await jouer([{ type: 'pawn-moved', seat: 1, pawn: 2, from: LADDER_START, to: LADDER_START + 2, path: [LADDER_START + 1, LADDER_START + 2] }]);
    expect(moments()).toEqual(['pas', 'pion-pose']);
  });

  it('un 6 : le dé jeté, le pion qui sort, puis « on rejoue »', async () => {
    await jouer([
      { type: 'dice-rolled', seat: 0, value: 6, rerollIndex: 0 },
      { type: 'pawn-out', seat: 0, pawn: 1 },
      { type: 'extra-turn', seat: 0 },
    ]);
    expect(moments()).toEqual(['de-jete', 'sortie', 'six']);
  });

  it('une prise : le choc, et le « boing » 80 ms plus tard', async () => {
    await jouer([
      { type: 'pawn-moved', seat: 0, pawn: 0, from: 3, to: 4, path: [4] },
      { type: 'pawn-captured', seat: 2, pawn: 1, by: 0 },
    ]);
    expect(moments()).toEqual(['pion-pose', 'prise', 'boing']);
    expect(journal[1]!.retard).toBe(0);
    expect(journal[2]!.retard).toBeCloseTo(0.08, 6);
  });

  it('l’arrivée au centre, puis la victoire', async () => {
    await jouer([
      { type: 'pawn-moved', seat: 3, pawn: 0, from: HOME - 1, to: HOME, path: [HOME] },
      { type: 'pawn-home', seat: 3, pawn: 0 },
      { type: 'game-end', winner: 3, order: [3, 0, 1, 2] },
    ]);
    expect(moments()).toEqual(['pion-pose', 'arrive', 'victoire']);
  });

  it('rebond, troisième 6 et main passée restent muets', async () => {
    await jouer([
      { type: 'pawn-bounced', seat: 0, pawn: 0, overshoot: 2 },
      { type: 'turn-cancelled', seat: 0, reason: 'three-sixes' },
      { type: 'turn-passed', seat: 0, reason: 'no-move' },
    ]);
    expect(moments()).toEqual([]);
  });

  it('le dé secoué au clic s’éteint quand le dé est jeté', async () => {
    const sons = await import('./bruitages.js');
    sons.deSecoue();
    const secoue = faux.sources.at(-1)!;
    const gain = faux.gains.at(-1)!;
    await new Promise((fini) => setTimeout(fini, ANTI_RAFALE_MS + 2));
    sons.deJete();
    expect(moments()).toEqual(['de-secoue', 'de-jete']);
    // Le contexte n'a pas avancé : on laisse au geste ses 250 ms, puis fondu.
    expect(gain.gain.setTargetAtTime).toHaveBeenCalledWith(0, expect.closeTo(10 + sons.SECOUE_MIN_S, 6), expect.any(Number));
    expect((secoue as unknown as { stop: ReturnType<typeof vi.fn> }).stop).toHaveBeenCalled();
  });

  it('chaque son part avec son image : à la lecture du battement, pas à la réception', async () => {
    const { sonsDuBattement } = await import('./declencheurs.js');
    const { useStore } = await import('../lib/store.js');
    const enAttente: (() => void)[] = [];
    const planifier: Scheduler = (run) => {
      enAttente.push(run);
      return () => undefined;
    };
    const vus: string[] = [];
    const file = createSyncQueue(
      {
        applyState: () => undefined,
        playBeat: (beat) => {
          useStore.getState().playBeat(beat);
          vus.push(beat.event?.type ?? 'fin');
          sonsDuBattement(beat);
        },
        setSyncing: () => undefined,
      },
      { scheduler: planifier },
    );
    file.push(
      charge([
        { type: 'dice-rolled', seat: 0, value: 2, rerollIndex: 0 },
        { type: 'pawn-moved', seat: 0, pawn: 0, from: 3, to: 5, path: [4, 5] },
      ]),
    );
    // Réception : seul le premier battement (le dé) est joué, donc seul le dé sonne.
    expect(vus).toEqual(['dice-rolled']);
    expect(moments()).toEqual(['de-jete']);
    for (const attendu of [['pas'], ['pion-pose']]) {
      await new Promise((fini) => setTimeout(fini, ANTI_RAFALE_MS + 2));
      enAttente.shift()!();
      expect(moments().slice(-1)).toEqual(attendu);
      expect(journal.length).toBe(vus.filter((v) => v !== 'fin').length);
    }
  });
});

describe('déclencheurs — à l’image', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('le son attend l’image suivante, se tait onglet caché ou image trop tardive', async () => {
    vi.resetModules();
    const images: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (rappel: () => void) => images.push(rappel));
    let maintenant = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => maintenant);
    const sons = await import('./bruitages.js');
    const six = vi.spyOn(sons, 'six').mockImplementation(() => undefined);
    const { sonsDuBattement, RETARD_MAX_MS } = await import('./declencheurs.js');
    const beat = { event: { type: 'extra-turn', seat: 0 } as GameEvent, move: null, hold: 1 };

    sonsDuBattement(beat);
    expect(six).not.toHaveBeenCalled();
    images.shift()!();
    expect(six).toHaveBeenCalledTimes(1);

    sonsDuBattement(beat);
    maintenant += RETARD_MAX_MS + 1;
    images.shift()!();
    expect(six).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    sonsDuBattement(beat);
    expect(images).toHaveLength(0);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    vi.restoreAllMocks();
  });
});
