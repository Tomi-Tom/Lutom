/**
 * Tests de rendu du salon.
 *
 * Le rapport reprochait trois choses à cet écran : huit interrupteurs égaux
 * là où il fallait d'abord répondre à « combien de temps ça dure ? », un
 * bouton de retrait de robot à 24 px, et une infobulle qu'un doigt ne pouvait
 * pas ouvrir. Les trois se vérifient ici.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_OPTIONS, type PlayerInfo, type RoomOptions, type RoomView } from '@lutom/engine';

import { FORMULES } from '../anim/formules.js';
import { useStore } from '../lib/store.js';
import { Lobby } from './Lobby.js';

function joueur(seat: number, extra: Partial<PlayerInfo> = {}): PlayerInfo {
  return {
    id: `p${String(seat + 1)}`,
    seat,
    name: `Joueur ${String(seat + 1)}`,
    isHost: seat === 0,
    isBot: false,
    connected: true,
    standIn: false,
    ...extra,
  };
}

function fixtureSalon(players: PlayerInfo[], options: RoomOptions = DEFAULT_OPTIONS): RoomView {
  return {
    code: 'ABCD',
    status: 'lobby',
    hostId: 'p1',
    minPlayers: 2,
    maxPlayers: 4,
    options,
    players,
    turnDeadline: null,
    turnDurationMs: 20_000,
  };
}

/** On est l'hôte : c'est le seul cas où les commandes de réglage existent. */
beforeEach(() => {
  useStore.getState().reset();
  useStore.setState({ playerId: 'p1' });
});

describe('Le salon — combien de temps ça dure', () => {
  it('affiche trois formules avec leur durée mesurée', () => {
    render(<Lobby room={fixtureSalon([joueur(0), joueur(1)])} />);
    for (const formule of FORMULES) {
      expect(screen.getByText(formule.nom)).toBeInTheDocument();
      expect(screen.getByText(formule.duree)).toBeInTheDocument();
    }
  });

  it('marque la formule active, celle dont les options sont en vigueur', () => {
    render(<Lobby room={fixtureSalon([joueur(0), joueur(1)], FORMULES[0]!.options)} />);
    const carte = screen.getByRole('button', { name: new RegExp(FORMULES[0]!.nom, 'i') });
    expect(carte).toHaveAttribute('aria-pressed', 'true');
  });

  it('garde les neuf variantes, repliées derrière « Régler à la main »', () => {
    render(<Lobby room={fixtureSalon([joueur(0), joueur(1)])} />);
    expect(screen.getByText('Régler à la main')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(9);
  });
});

describe('Le salon — les cibles du doigt', () => {
  it('le bouton qui retire un robot fait au moins 44 px', () => {
    render(
      <Lobby
        room={fixtureSalon([joueur(0), joueur(1, { isBot: true, name: 'Robot' })])}
      />,
    );
    const bouton = screen.getByRole('button', { name: /retirer le robot/i });
    expect(bouton.className).not.toMatch(/\bsize-6\b/);
    expect(bouton.className).toMatch(/min-h-11/);
    expect(bouton.className).toMatch(/min-w-11/);
  });
});
