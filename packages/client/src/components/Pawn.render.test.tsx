/**
 * Les allures du cheval.
 *
 * Les signatures de la refonte se lisent dans la classe du pion. Le mouvement
 * lui-même se juge à l'œil ; ce qui se teste, c'est que le bon pion porte la
 * bonne allure au bon moment — c'est là que les régressions se glissent.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { campOf } from '../anim/tokens.js';
import { Pawn, type PawnAccent, type PawnProps } from './Pawn.js';

function pion(accent: PawnAccent | null, extra: Partial<PawnProps> = {}) {
  const props: PawnProps = {
    camp: campOf(0),
    point: { x: 50, y: 50 },
    radius: 3,
    boardRotation: 0,
    accent,
    playable: false,
    aimed: false,
    home: false,
    label: 'Cheval 1',
    testId: 'pion-0-0',
    ...extra,
  };
  // Un pion est un `<g>` : il lui faut un `<svg>` autour pour exister.
  return (
    <svg>
      <Pawn {...props} />
    </svg>
  );
}

describe('Les allures du cheval', () => {
  it('un pion en mouvement porte la classe de galop', () => {
    render(pion({ id: 1, type: 'pawn-moved' }));
    expect(screen.getByTestId('pion-0-0')).toHaveClass('pion-galop');
  });

  it('au repos, il ne galope pas', () => {
    render(pion(null));
    expect(screen.getByTestId('pion-0-0')).not.toHaveClass('pion-galop');
  });
});
