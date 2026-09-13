/**
 * Tests de rendu de la fin de partie.
 *
 * Ce que la tâche 3.6 vérifie : l'écran de fin est bien posé dans le cadre
 * commun — il porte le fil `TBP-003` et les trois actions standard — **sans**
 * que le podium soit réduit aux trois lignes fixes du gabarit. Le podium a
 * autant de lignes qu'il y a de joueurs, de deux à quatre : c'est le contenu
 * propre de Lutom, et le cadre lui laisse le milieu.
 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createGame, DEFAULT_OPTIONS, viewFor, type RoomView } from '@lutom/engine';

import { GameOver } from './Overlays.js';

function fixtureRoom(playerCount: number): RoomView {
  const noms = ['Camarade', 'Zoé', 'Ravi', 'Lou'];
  return {
    code: 'ABCD',
    status: 'playing',
    hostId: 'p1',
    minPlayers: 2,
    maxPlayers: 4,
    options: DEFAULT_OPTIONS,
    players: Array.from({ length: playerCount }, (_, seat) => ({
      id: `p${String(seat + 1)}`,
      seat,
      name: noms[seat] ?? `Joueur ${String(seat + 1)}`,
      isHost: seat === 0,
      isBot: false,
      connected: true,
      standIn: false,
    })),
    turnDeadline: null,
    turnDurationMs: 20_000,
  };
}

/** Une partie finie, siège 0 vainqueur, vue depuis le siège 0. */
function fixtureFinie(playerCount: number) {
  const state = createGame({ playerCount, options: DEFAULT_OPTIONS }, { nextInt: () => 0 });
  return viewFor({ ...state, status: 'finished', winner: 0, order: [0] }, 0);
}

describe('La fin de partie, dans le cadre commun', () => {
  it('porte le fil TBP-003 et les trois actions standard', () => {
    render(<GameOver game={fixtureFinie(2)} room={fixtureRoom(2)} isHost />);

    expect(screen.getAllByText(/TBP-003/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'REJOUER' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /arcade/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PARTAGER' })).toBeInTheDocument();
  });

  it('garde le podium complet — une ligne par joueur, pas trois lignes fixes', () => {
    for (const playerCount of [2, 3, 4]) {
      const { unmount } = render(
        <GameOver game={fixtureFinie(playerCount)} room={fixtureRoom(playerCount)} isHost />,
      );
      const podium = screen.getByRole('list', { name: 'Classement' });
      expect(within(podium).getAllByRole('listitem')).toHaveLength(playerCount);
      unmount();
    }
  });

  it('propose une revanche courte en plus de la revanche', () => {
    render(<GameOver game={fixtureFinie(2)} room={fixtureRoom(2)} isHost />);
    expect(screen.getByRole('button', { name: /revanche courte/i })).toBeInTheDocument();
  });

  it('ne propose la revanche courte qu’à l’hôte, seul à pouvoir relancer', () => {
    render(<GameOver game={fixtureFinie(2)} room={fixtureRoom(2)} isHost={false} />);
    expect(screen.queryByRole('button', { name: /revanche courte/i })).toBeNull();
  });

  it('retire le bouton REJOUER à qui n’est pas l’hôte', () => {
    render(<GameOver game={fixtureFinie(2)} room={fixtureRoom(2)} isHost={false} />);
    expect(screen.queryByRole('button', { name: 'REJOUER' })).toBeNull();
  });
});
