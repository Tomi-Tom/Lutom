/** La table sur un seul téléphone : mêmes messages que le salon, sans serveur. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chooseAction, DEFAULT_OPTIONS, HOME, createSeededRng, STABLE, type SyncPayload } from '@lutom/engine';

import { relire, TableLocale, vueLocale, type PartieLocale, type PlaceLocale } from './table.js';

const LEA: PlaceLocale = { nom: 'Léa', robot: false };
const TOM: PlaceLocale = { nom: 'Tom', robot: false };
const CARAMEL: PlaceLocale = { nom: 'Caramel', robot: true };

function table(graine = 7) {
  const recus: SyncPayload[] = [];
  const gardees: (PartieLocale | null)[] = [];
  const t = new TableLocale({ sync: (p) => recus.push(p), garder: (p) => gardees.push(p) }, createSeededRng(graine));
  return { t, recus, gardees, dernier: () => recus[recus.length - 1] as SyncPayload };
}

/** Joue le tour en cours comme une personne : ce que la vue propose, rien d'autre. */
function jouer(t: TableLocale, payload: SyncPayload): void {
  if (payload.game === null) throw new Error('aucune partie');
  t.jouer(chooseAction(payload.game));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('un seul téléphone', () => {
  it('donne toujours la vue de celui qui a la main, avec ses coups', () => {
    const { t, dernier } = table();
    t.commencer([LEA, TOM], DEFAULT_OPTIONS);
    const vus = new Set<number>();
    for (let i = 0; i < 80 && dernier().room.status === 'playing'; i += 1) {
      const { game } = dernier();
      expect(game?.seat).toBe(game?.current);
      if (game?.phase === 'await-move') expect(game.legalMoves.length).toBeGreaterThan(0);
      vus.add(game?.current ?? -1);
      jouer(t, dernier());
    }
    expect([...vus].sort()).toEqual([0, 1]);
  });

  it('fait jouer le robot tout seul, après l’affichage, sans rendre ses coups jouables', () => {
    const { t, recus, dernier } = table(3);
    t.commencer([LEA, CARAMEL], DEFAULT_OPTIONS);
    while (dernier().game?.current === 0) jouer(t, dernier());
    expect(dernier().game?.seat).toBe(0);
    expect(dernier().game?.legalMoves).toEqual([]);
    const avant = recus.length;
    vi.advanceTimersByTime(100);
    expect(recus).toHaveLength(avant);
    vi.advanceTimersByTime(15_000);
    expect(recus.length).toBeGreaterThan(avant);
  });

  it('se joue jusqu’au bout, puis oublie la partie gardée', () => {
    const { t, gardees, dernier } = table(11);
    t.commencer([LEA, TOM, CARAMEL], DEFAULT_OPTIONS);
    for (let i = 0; i < 5000 && dernier().room.status === 'playing'; i += 1) {
      if (dernier().game?.seat === dernier().game?.current) jouer(t, dernier());
      else vi.advanceTimersByTime(20_000);
    }
    expect(dernier().room.status).toBe('finished');
    expect(dernier().game?.pawns.flat()).toContain(HOME);
    expect(gardees[gardees.length - 1]).toBeNull();
    t.rejouer();
    expect(dernier().room.status).toBe('playing');
    expect(dernier().room.players.map((p) => p.name)).toEqual(['Léa', 'Tom', 'Caramel']);
    expect(dernier().game?.pawns.flat().every((p) => p === STABLE)).toBe(true);
  });

  it('reprend à l’identique après un rechargement', () => {
    const { t, gardees, dernier } = table(5);
    t.commencer([LEA, TOM], DEFAULT_OPTIONS);
    for (let i = 0; i < 9; i += 1) jouer(t, dernier());
    const relue = relire(JSON.parse(JSON.stringify(gardees[gardees.length - 1])));
    expect(relue).not.toBeNull();
    const autre = table();
    autre.t.reprendre(relue as PartieLocale);
    expect(autre.dernier().game).toEqual(dernier().game);
    expect(autre.dernier().events).toEqual([]);
  });

  it('un robot cesse de jouer quand on ferme la table', () => {
    const { t, recus, dernier } = table(3);
    t.commencer([LEA, CARAMEL], DEFAULT_OPTIONS);
    while (dernier().game?.current === 0) jouer(t, dernier());
    const avant = recus.length;
    t.fermer();
    vi.advanceTimersByTime(60_000);
    expect(recus).toHaveLength(avant);
  });

  it('refuse une table de robots et une partie gardée illisible', () => {
    const { t } = table();
    expect(() => t.commencer([CARAMEL, { ...CARAMEL, nom: 'Bijou' }], DEFAULT_OPTIONS)).toThrow();
    for (const brut of [null, 3, {}, { places: [LEA], game: {} }]) expect(relire(brut)).toBeNull();
  });

  it('le premier robot ne prive pas la table de son point de vue', () => {
    const { t, gardees } = table();
    t.commencer([CARAMEL, LEA], DEFAULT_OPTIONS);
    const partie = gardees[0] as PartieLocale;
    expect(vueLocale({ ...partie, game: { ...partie.game, current: 0 } }).game?.seat).toBe(1);
  });
});
