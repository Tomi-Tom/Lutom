/**
 * Premier test de rendu du client Lutom.
 *
 * Monte `Table` sur des états de fixture et vérifie ce que le joueur voit
 * réellement — régression du défaut P1 de `docs/refonte/audits/lutom.md` :
 * quatre chevaux à l'écurie sur un 6 ne proposaient pas un choix mais quatre
 * boutons strictement identiques. C'est la traduction état → affichage que
 * le rapport a trouvée entièrement non testée.
 *
 * Note d'écart avec le plan (tâche 2.3) : le plan attendait un unique bouton
 * « Cheval N » restant, affichant `describeTarget(STABLE)` (« à l'écurie »).
 * Ce n'est plus le comportement du code actuel, sur deux points vérifiés en
 * lisant `Table.tsx` : (1) `TurnBanner` n'affiche `MoveChoice` qu'à partir de
 * deux coups distincts — à un seul, elle affiche le texte « Un seul coup
 * possible : il part tout seul » et le tour se joue tout seul (`useAutoPace`
 * côté `App`), donc aucun bouton « Cheval N » ne reste monté ; (2) une sortie
 * d'écurie décrit sa case d'arrivée sur le circuit (`describeTarget(0)` →
 * « case 1 »), jamais « à l'écurie » — ce libellé ne s'affiche que pour un
 * coup qui *renvoie* un cheval adverse à l'écurie. Les deux tests ci-dessous
 * vérifient donc le même défaut P1 (dédoublonnage) au niveau où il se voit
 * réellement à l'écran.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createGame, DEFAULT_OPTIONS, STABLE, viewFor, type GameState, type RoomView } from '@lutom/engine';

import { useStore } from '../lib/store.js';
import { Table } from './Table.js';

const ZERO_RNG = { nextInt: () => 0 };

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

function renderTable(state: GameState): void {
  useStore.getState().reset();
  useStore.setState({
    game: viewFor(state, 0),
    pawns: state.pawns.map((row) => [...row]),
    syncing: false,
    playerId: 'p1',
  });
  render(<Table room={fixtureRoom()} />);
}

describe('Table — quatre chevaux à l’écurie, un 6', () => {
  it('ne propose pas quatre boutons de coup identiques : elle joue le coup unique toute seule', () => {
    const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, ZERO_RNG);
    // Quatre chevaux à l'écurie côté siège 0, un 6 déjà lancé : le cas exact
    // du rapport, « quatre boutons strictement identiques ».
    renderTable({ ...state, die: 6, phase: 'await-move' });

    expect(screen.queryAllByRole('button', { name: /^Cheval \d/ })).toHaveLength(0);
    expect(screen.getByText('Un seul coup possible : il part tout seul')).toBeInTheDocument();
  });
});

describe('Table — un cheval en piste et trois à l’écurie, un 6', () => {
  it('propose exactement deux coups (dédoublonnés), chacun avec sa case d’arrivée', () => {
    const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, ZERO_RNG);
    const pawns = state.pawns.map((row) => [...row]);
    pawns[0] = [10, STABLE, STABLE, STABLE];
    renderTable({ ...state, pawns, die: 6, phase: 'await-move' });

    const boutons = screen.getAllByRole('button', { name: /^Cheval \d/ });
    expect(boutons).toHaveLength(2);
    expect(screen.getByText('case 17')).toBeInTheDocument(); // cheval 1 : 10 + 6
    expect(screen.getByText('case 1')).toBeInTheDocument(); // sortie d’écurie, un seul bouton pour trois chevaux
  });
});

describe('Table — le bouton de son', () => {
  it('la table porte un bouton de son, hors de la bande d’action du bas', () => {
    const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, ZERO_RNG);
    renderTable(state);

    const bouton = screen.getByRole('button', { name: /son/i });
    // jsdom ne fait pas de mise en page : le test tient la présence et le
    // rôle. Que le bouton reste dans l'en-tête et jamais dans `.lutom-actions`
    // se vérifie à l'œil sur les trois formats (tâche 6.2).
    expect(bouton).toBeInTheDocument();
    expect(bouton.closest('header')).not.toBeNull();
  });
});
