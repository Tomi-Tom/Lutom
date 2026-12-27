/** Lutom au téléphone : ce qu'on touche, et ce que cela fait. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createGame, DEFAULT_OPTIONS, legalMoves, positionXY, STABLE, viewFor, type GameState, type RoomView } from '@lutom/engine';

import { tourner } from '../grenier/peinture.js';
import { boardRotation } from '../lib/layout.js';
import { useStore } from '../lib/store.js';
import { Accueil } from './Accueil.js';
import { nommer, robotLibre } from './Autour.js';
import { Cornet } from './Cornet.js';
import { chevalVise } from './doigt.js';
import { Partie } from './Partie.js';

vi.mock('../lib/actions.js', async (original) => ({
  ...(await original<typeof import('../lib/actions.js')>()),
  move: vi.fn(() => Promise.resolve(null)),
  roll: vi.fn(() => Promise.resolve(null)),
}));
const actions = await import('../lib/actions.js');

const ZERO = { nextInt: () => 0 };

function salle(): RoomView {
  const joueur = (seat: number, name: string) => ({ id: `p${String(seat)}`, seat, name, isHost: seat === 0, isBot: false, connected: true, standIn: false });
  return {
    code: 'ABCD',
    status: 'playing',
    hostId: 'p0',
    minPlayers: 2,
    maxPlayers: 4,
    options: DEFAULT_OPTIONS,
    players: [joueur(0, 'Léa'), joueur(1, 'Zoé')],
    turnDeadline: null,
    turnDurationMs: 20_000,
  };
}

function monter(state: GameState, extra: { local?: boolean; seat?: number; connected?: boolean } = {}) {
  useStore.getState().reset();
  useStore.setState({
    game: viewFor(state, extra.seat ?? 0),
    pawns: state.pawns.map((row) => [...row]),
    syncing: false,
    playerId: 'p0',
    local: extra.local ?? false,
    connected: extra.connected ?? true,
  });
  render(<Partie room={salle()} />);
}

const depart = () => createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, ZERO);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('l’accueil', () => {
  it('ouvre les deux façons de jouer, le code et les robots, sans rien déplier', () => {
    render(<Accueil initialCode="" onSeulIci={vi.fn()} />);
    for (const nom of [/chacun le sien/i, /un seul téléphone/i, /j’ai un code/i, /contre les robots/i]) {
      expect(screen.getByRole('button', { name: nom })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /arcade/i })).toHaveAttribute('href', expect.stringContaining('TBP-003'));
  });

  it('avec un lien d’invitation, la table passe devant', () => {
    render(<Accueil initialCode="KBRT" onSeulIci={vi.fn()} />);
    expect(screen.getByRole('button', { name: /rejoindre la table KBRT/i })).toBeInTheDocument();
  });

  it('sans nom, il montre l’étiquette au lieu de se taire', () => {
    render(<Accueil initialCode="" onSeulIci={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /chacun le sien/i }));
    expect(screen.getByText(/écrivez votre nom ici/i)).toBeInTheDocument();
  });
});

describe('le cornet', () => {
  const lever = (bouton: HTMLElement) => {
    // jsdom ne connaît ni la capture ni le pointeur principal.
    bouton.setPointerCapture = () => undefined;
    fireEvent(bouton, new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
  };

  it('un clic de clavier ou de lecteur d’écran lance le dé, à son tour seulement', () => {
    const lancer = vi.fn();
    const { rerender } = render(<Cornet pret={false} titre="Le cornet attend" detail="" onLancer={lancer} />);
    lever(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('button'));
    expect(lancer).not.toHaveBeenCalled();
    rerender(<Cornet pret titre="Lancer le dé" detail="" onLancer={lancer} />);
    fireEvent.click(screen.getByRole('button', { name: /lancer le dé/i }));
    expect(lancer).toHaveBeenCalledTimes(1);
  });
});

describe('la partie', () => {
  it('écrit les noms sur les écuries et dit à qui c’est', () => {
    monter(depart());
    expect(screen.getByText('À vous !')).toBeInTheDocument();
    expect(screen.getByText('Zoé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /lancer le dé/i }));
    expect(actions.roll).toHaveBeenCalledTimes(1);
  });

  it('sur un seul téléphone, nomme la personne et ne montre aucune minuterie', () => {
    monter({ ...depart(), current: 1 }, { local: true, seat: 1 });
    expect(screen.getByText('À toi, Zoé !')).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('propose chaque coup par son effet, et ignore un doigt déjà posé là', () => {
    const horloge = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const state = depart();
    const pawns = state.pawns.map((row) => [...row]);
    pawns[0] = [10, STABLE, STABLE, STABLE];
    monter({ ...state, pawns, die: 6, phase: 'await-move' });
    const choix = within(screen.getByRole('group', { name: /quel cheval avance/i }));
    expect(choix.getAllByRole('button')).toHaveLength(2);
    const sortir = choix.getByRole('button', { name: /sort de l’écurie/i });
    fireEvent.click(sortir);
    expect(actions.move).not.toHaveBeenCalled();
    horloge.mockReturnValue(1400);
    fireEvent.click(sortir);
    expect(actions.move).toHaveBeenCalledWith(1);
    horloge.mockRestore();
  });

  it('coupure : elle se dit, et le cornet ne lance plus', () => {
    monter(depart(), { connected: false });
    expect(screen.getByText(/connexion perdue/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /lancer le dé/i }));
    expect(actions.roll).not.toHaveBeenCalled();
  });

  it('la boîte garde tout ce qui est replié, et ne quitte qu’au second toucher', () => {
    monter(depart());
    fireEvent.click(screen.getByRole('button', { name: /la boîte/i }));
    const boite = within(screen.getByRole('dialog', { name: 'La boîte' }));
    for (const texte of [/ambiance/i, /règles de cette partie/i, /le carnet/i, 'ABCD']) expect(boite.getByText(texte)).toBeInTheDocument();
    fireEvent.click(boite.getByRole('button', { name: 'Quitter la partie' }));
    expect(boite.getByRole('button', { name: /oui, laisser ma place/i })).toBeInTheDocument();
  });
});

describe('le doigt sur le plateau', () => {
  const state = { ...depart(), pawns: [[10, STABLE, STABLE, STABLE], [STABLE, STABLE, STABLE, STABLE]], die: 6, phase: 'await-move' as const };
  const moves = legalMoves(state, 0, 6).filter((m) => m.pawn < 2);
  const rotation = boardRotation(0);

  it('désigne le cheval le plus proche, même visé à côté', () => {
    const cheval = tourner(positionXY(0, 10, 0), rotation);
    expect(chevalVise(moves, 0, rotation, { x: cheval.x + 6, y: cheval.y - 5 })).toBe(0);
    const ecurie = tourner(positionXY(0, STABLE, 1), rotation);
    expect(chevalVise(moves, 0, rotation, { x: ecurie.x - 4, y: ecurie.y + 4 })).toBe(1);
  });

  it('accepte aussi la case d’arrivée, et ne joue rien au milieu de nulle part', () => {
    const but = tourner(positionXY(0, 16, 0), rotation);
    expect(chevalVise(moves, 0, rotation, but)).toBe(0);
    expect(chevalVise(moves, 0, rotation, tourner(positionXY(2, STABLE, 0), rotation))).toBeNull();
  });
});

describe('la tablée d’un seul téléphone', () => {
  it('donne un nom à chacun, jamais deux fois le même', () => {
    const places = nommer([
      { nom: ' Léa ', robot: false },
      { nom: 'Léa', robot: false },
      { nom: '', robot: false },
    ]);
    expect(places.map((p) => p.nom)).toEqual(['Léa', 'Léa 2', 'Joueur 3']);
  });

  it('prend un robot qui n’est pas déjà assis', () => {
    expect(robotLibre([{ nom: 'Caramel', robot: true }])).not.toBe('Caramel');
  });
});
