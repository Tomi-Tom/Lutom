/**
 * Ce que le plateau montre de lui-même.
 *
 * Une signature de la refonte s'y accroche pour l'instant : la cloche de
 * départ, qui sonne quand un cheval quitte son écurie. Elle répond à l'état du
 * jeu, et c'est cette correspondance — pas le mouvement — qui se vérifie ici.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createGame, DEFAULT_OPTIONS, STABLE, viewFor } from '@lutom/engine';

import type { BeatView } from '../lib/store.js';
import { Board } from './Board.js';

function plateau(pawns: number[][], beat: BeatView | null) {
  const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, { nextInt: () => 0 });
  const game = viewFor({ ...state, pawns }, 0);
  return (
    <Board game={game} pawns={pawns} moves={[]} beat={beat} awaiting={false} onPick={() => {}} />
  );
}

const AU_PRE = (): number[][] => [
  [STABLE, STABLE, STABLE, STABLE],
  [STABLE, STABLE, STABLE, STABLE],
];

describe('La cloche de départ', () => {
  it('sonne quand un cheval sort de l’écurie', () => {
    const pawns = AU_PRE();
    pawns[0] = [0, STABLE, STABLE, STABLE];
    render(plateau(pawns, { id: 1, event: { type: 'pawn-out', seat: 0, pawn: 0 } }));
    expect(screen.getByTestId('cloche-depart')).toBeInTheDocument();
  });

  it('ne sonne pas quand rien ne sort', () => {
    render(plateau(AU_PRE(), null));
    expect(screen.queryByTestId('cloche-depart')).toBeNull();
  });

  it('ne sonne qu’au-dessus de l’écurie concernée, pas des quatre', () => {
    const pawns = AU_PRE();
    pawns[1] = [0, STABLE, STABLE, STABLE];
    render(plateau(pawns, { id: 2, event: { type: 'pawn-out', seat: 1, pawn: 0 } }));
    expect(screen.getAllByTestId('cloche-depart')).toHaveLength(1);
  });
});
