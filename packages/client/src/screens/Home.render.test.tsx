/**
 * Tests de rendu de l'accueil : ce que le joueur voit avant d'avoir rejoint
 * une table.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Home } from './Home.js';

describe('Home — le cadre commun', () => {
  it('l’accueil porte le lien vers l’arcade, identifié TBP-003', () => {
    render(<Home initialCode="" />);
    const lien = screen.getByRole('link', { name: /arcade/i });
    expect(lien).toHaveAttribute('href', expect.stringContaining('TBP-003'));
  });
});
