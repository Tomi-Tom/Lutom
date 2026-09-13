/**
 * Tests de rendu de l'accueil : ce que le joueur voit avant d'avoir rejoint
 * une table.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Home } from './Home.js';

describe('Home — le cadre commun', () => {
  it('propose de courir seul contre les robots, en plus de créer et rejoindre', () => {
    render(<Home initialCode="" />);
    expect(screen.getByRole('button', { name: /courir seul/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ouvrir une table/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /rejoindre/i })).toBeInTheDocument();
  });

  it('l’accueil porte le lien vers l’arcade, identifié TBP-003', () => {
    render(<Home initialCode="" />);
    const lien = screen.getByRole('link', { name: /arcade/i });
    expect(lien).toHaveAttribute('href', expect.stringContaining('TBP-003'));
  });
});
