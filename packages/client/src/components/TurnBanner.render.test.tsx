/**
 * Le bandeau de tour ne doit jamais disparaître.
 *
 * Défaut P2 du rapport, axe D : entre « lancez le dé » et « choisissez un
 * cheval », `AnimatePresence mode="wait"` sortait le bandeau *puis* faisait
 * entrer le suivant — une image vide au milieu, juste au-dessus du bouton,
 * c'est-à-dire là où l'oeil revient. Le nœud extérieur, lui, reste monté :
 * c'est lui que ce test suit d'un rendu à l'autre.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createGame, DEFAULT_OPTIONS, viewFor, type RoomView } from '@lutom/engine';

import { campOf } from '../anim/tokens.js';
import { TurnBanner } from './TurnBanner.js';

function fixtureRoom(): RoomView {
  return {
    code: 'ABCD',
    status: 'playing',
    hostId: 'p1',
    minPlayers: 2,
    maxPlayers: 4,
    options: DEFAULT_OPTIONS,
    players: [
      { id: 'p1', seat: 0, name: 'Camarade', isHost: true, isBot: false, connected: true, standIn: false },
      { id: 'p2', seat: 1, name: 'Zoé', isHost: false, isBot: false, connected: true, standIn: false },
    ],
    turnDeadline: null,
    turnDurationMs: 20_000,
  };
}

function bandeau(phase: 'await-roll' | 'await-move') {
  const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, { nextInt: () => 0 });
  const game = viewFor({ ...state, phase, die: phase === 'await-move' ? 6 : null }, 0);
  return (
    <TurnBanner
      game={game}
      room={fixtureRoom()}
      camp={campOf(0)}
      name="Camarade"
      roll={null}
      mine
      offset={0}
    />
  );
}

describe('Le bandeau de tour', () => {
  it('ne se démonte jamais entre deux phases', () => {
    const { rerender } = render(bandeau('await-roll'));
    expect(screen.getByText(/lancez le dé/i)).toBeInTheDocument();
    const avant = screen.getByRole('status');

    rerender(bandeau('await-move'));
    const apres = screen.getByRole('status');

    // Le même nœud, pas seulement un nœud de même rôle : c'est la persistance
    // qui est en cause, et deux nœuds successifs la simuleraient.
    expect(apres).toBe(avant);
    expect(apres).toBeInTheDocument();
  });

  it('laisse les deux bandeaux se croiser plutôt que de sortir avant d’entrer', () => {
    const { rerender } = render(bandeau('await-roll'));
    rerender(bandeau('await-move'));
    // `mode="wait"` ne monte l'entrant qu'une fois le sortant parti : les deux
    // présents au même rendu prouvent la transition croisée.
    expect(screen.getByRole('status').querySelectorAll('[data-bandeau]')).toHaveLength(2);
  });

  it('dit « Zoé rejoue » quand c’est l’adversaire qui a fait 6, « vous rejouez » sinon', () => {
    const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, { nextInt: () => 0 });
    const game = viewFor({ ...state, current: 1, sixStreak: 1 }, 0);
    const { rerender } = render(
      <TurnBanner game={game} room={fixtureRoom()} camp={campOf(2)} name="Zoé" roll={null} mine={false} offset={0} />,
    );
    expect(screen.getByText('un 6 — Zoé rejoue')).toBeInTheDocument();
    expect(screen.queryByText('un 6 — vous rejouez')).toBeNull();
    const mien = viewFor({ ...state, current: 0, sixStreak: 1 }, 0);
    rerender(
      <TurnBanner game={mien} room={fixtureRoom()} camp={campOf(0)} name="Camarade" roll={null} mine offset={0} />,
    );
    expect(screen.getByText('un 6 — vous rejouez')).toBeInTheDocument();
  });
});
