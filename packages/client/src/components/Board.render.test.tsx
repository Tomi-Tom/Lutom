/**
 * Ce que le plateau montre de lui-même.
 *
 * Deux signatures de la refonte s'y accrochent : la cloche de départ, qui
 * sonne quand un cheval quitte son écurie, et les marches de l'échelle qui
 * s'allument devant un cheval dans la dernière ligne droite. Toutes deux
 * répondent à l'état du jeu, et c'est cette correspondance — pas le
 * mouvement — qui se vérifie ici.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createGame, DEFAULT_OPTIONS, STABLE, TRACK, viewFor } from '@lutom/engine';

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
    render(plateau(pawns, { id: 1, hold: 450, event: { type: 'pawn-out', seat: 0, pawn: 0 } }));
    expect(screen.getByTestId('cloche-depart')).toBeInTheDocument();
  });

  it('ne sonne pas quand rien ne sort', () => {
    render(plateau(AU_PRE(), null));
    expect(screen.queryByTestId('cloche-depart')).toBeNull();
  });

  it('ne sonne qu’au-dessus de l’écurie concernée, pas des quatre', () => {
    const pawns = AU_PRE();
    pawns[1] = [0, STABLE, STABLE, STABLE];
    render(plateau(pawns, { id: 2, hold: 450, event: { type: 'pawn-out', seat: 1, pawn: 0 } }));
    expect(screen.getAllByTestId('cloche-depart')).toHaveLength(1);
  });
});

describe('La dernière ligne droite', () => {
  it('allume une marche par pas restant devant un cheval en échelle', () => {
    const pawns = AU_PRE();
    // L'échelle compte six marches (`TRACK` à `TRACK + 5`) : posé sur la
    // quatrième, il lui en reste deux devant lui.
    pawns[0] = [TRACK + 3, STABLE, STABLE, STABLE];
    render(plateau(pawns, null));
    expect(screen.getAllByTestId('marche-allumee')).toHaveLength(2);
  });

  it('n’allume rien tant que personne n’est entré dans l’échelle', () => {
    render(plateau(AU_PRE(), null));
    expect(screen.queryAllByTestId('marche-allumee')).toHaveLength(0);
  });
});
