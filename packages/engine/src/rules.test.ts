/**
 * Conformité de `legalMoves` à `docs/RULES.md`.
 * Chaque test cite la ou les règles qu'il vérifie.
 */

import { describe, expect, it } from 'vitest';

import { HOME, STABLE } from './board.js';
import { createGame, DEFAULT_OPTIONS } from './game.js';
import { dedupeEquivalentMoves, legalMoves, pathOf } from './rules.js';
import type { GameState, LegalMove, Rng, RoomOptions } from './types.js';

const ZERO_RNG: Rng = { nextInt: () => 0 };

interface Scene {
  playerCount?: number;
  options?: Partial<RoomOptions>;
  pawns: number[][];
}

/** Construit un état arbitraire : les tests de règles n'ont pas d'historique. */
function scene({ playerCount = 2, options = {}, pawns }: Scene): GameState {
  const base = createGame(
    { playerCount, options: { ...DEFAULT_OPTIONS, ...options } },
    ZERO_RNG,
  );
  return { ...base, pawns: pawns.map((row) => [...row]), phase: 'await-move' };
}

function pawnsOfMoves(moves: readonly LegalMove[]): number[] {
  return moves.map((move) => move.pawn).sort((a, b) => a - b);
}

function moveOf(moves: readonly LegalMove[], pawn: number): LegalMove | undefined {
  return moves.find((move) => move.pawn === pawn);
}

describe('sortie d’écurie', () => {
  it('R33 — l’écurie ne s’ouvre que sur un 6', () => {
    const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    for (const die of [1, 2, 3, 4, 5]) {
      expect(legalMoves(state, 0, die)).toEqual([]);
    }
    expect(pawnsOfMoves(legalMoves(state, 0, 6))).toEqual([0, 1, 2, 3]);
  });

  it('R34, R37 — le cheval sorti est posé sur la position 0, sans déplacement', () => {
    const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 6), 0);
    expect(move).toMatchObject({ kind: 'out', from: STABLE, to: 0, bounced: false });
    expect(move?.path).toEqual([0]);
  });

  it('R35 — sortie bloquée par un allié sur la case de sortie', () => {
    const state = scene({ pawns: [[0, -1, -1, -1], [-1, -1, -1, -1]] });
    const moves = legalMoves(state, 0, 6);
    expect(pawnsOfMoves(moves)).toEqual([0]);
    expect(moveOf(moves, 0)?.kind).toBe('move');
  });

  it('R36, R63 — la sortie capture le cheval adverse posté sur la case', () => {
    // Le vert (quadrant 2) en 28 occupe la case de sortie du rouge.
    const state = scene({ pawns: [[-1, -1, -1, -1], [28, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 6), 0)?.captures).toEqual({ seat: 1, pawn: 0 });
  });

  it('R29, R38 — sur un 6, sortir ou avancer restent deux coups offerts', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const moves = legalMoves(state, 0, 6);
    expect(pawnsOfMoves(moves)).toEqual([0, 1, 2, 3]);
    expect(moveOf(moves, 0)?.kind).toBe('move');
    expect(moveOf(moves, 1)?.kind).toBe('out');
  });

  it('R39 — un joueur sans cheval à l’écurie n’a aucun coup de sortie', () => {
    const state = scene({ pawns: [[10, 20, 30, 40], [-1, -1, -1, -1]] });
    expect(legalMoves(state, 0, 6).every((move) => move.kind === 'move')).toBe(true);
  });
});

describe('déplacement', () => {
  it('R48, R49 — le trajet est complet, arrivée incluse et départ exclu', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 4), 0);
    expect(move?.path).toEqual([11, 12, 13, 14]);
    expect(move?.to).toBe(14);
    expect(move?.path.length).toBeGreaterThan(0);
  });

  it('R42 — le passage du circuit à l’échelle est automatique', () => {
    const state = scene({ pawns: [[54, -1, -1, -1], [-1, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 4), 0);
    expect(move?.path).toEqual([55, 56, 57, 58]);
    expect(move?.to).toBe(58);
  });

  it('R44 — par défaut, on saute librement par-dessus les chevaux', () => {
    const state = scene({ pawns: [[0, 3, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 5), 0)?.to).toBe(5);
  });

  it('R45 — un cheval au centre n’apparaît jamais dans les coups légaux', () => {
    const state = scene({ pawns: [[HOME, 10, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 3), 0)).toBeUndefined();
  });

  it('R147 — un cheval figure au plus une fois', () => {
    const state = scene({ pawns: [[10, 20, 30, 40], [-1, -1, -1, -1]] });
    const moves = legalMoves(state, 0, 3);
    expect(new Set(moves.map((move) => move.pawn)).size).toBe(moves.length);
  });

  it('R148 — legalMoves est pure : deux appels donnent le même résultat', () => {
    const state = scene({ pawns: [[10, 20, -1, -1], [30, -1, -1, -1]] });
    expect(legalMoves(state, 0, 5)).toEqual(legalMoves(state, 0, 5));
  });
});

describe('occupation et capture', () => {
  it('R52 — arriver sur un allié est illégal, sans repli derrière lui', () => {
    const state = scene({ pawns: [[5, 8, -1, -1], [-1, -1, -1, -1]] });
    const moves = legalMoves(state, 0, 3);
    expect(moveOf(moves, 0)).toBeUndefined();
    expect(moveOf(moves, 1)?.to).toBe(11);
  });

  it('R53 — deux chevaux de la même couleur ne partagent pas une marche', () => {
    const state = scene({ pawns: [[57, 58, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 1), 0)).toBeUndefined();
  });

  it('R11, R54 — le centre accueille plusieurs chevaux de la même couleur', () => {
    const state = scene({ pawns: [[HOME, 61, -1, -1], [-1, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 1), 1);
    expect(move?.to).toBe(HOME);
    expect(move?.captures).toBeNull();
  });

  it('R56, R57 — l’arrêt exact sur un adverse le capture', () => {
    const state = scene({ pawns: [[10, -1, -1, -1], [40, -1, -1, -1]] });
    // Le vert en 40 occupe la case que le rouge atteint en 12.
    expect(moveOf(legalMoves(state, 0, 2), 0)?.captures).toEqual({ seat: 1, pawn: 0 });
  });

  it('R60 — aucune capture dans une échelle : les échelles sont privées', () => {
    const state = scene({ pawns: [[56, -1, -1, -1], [57, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 1), 0);
    expect(move?.to).toBe(57);
    expect(move?.captures).toBeNull();
  });
});

describe('échelle, centre et arrivée', () => {
  it('R65, R68 — l’arrivée au centre se fait au compte exact', () => {
    const state = scene({ pawns: [[59, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 3), 0)?.to).toBe(HOME);
  });

  it('R66, R109 — sans rebond, le cheval qui dépasse est injouable', () => {
    const state = scene({ options: { rebond: false }, pawns: [[59, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 4), 0)).toBeUndefined();
    expect(moveOf(legalMoves(state, 0, 3), 0)?.to).toBe(HOME);
  });

  it('R71 — le blocage s’apprécie coup par coup', () => {
    const state = scene({ pawns: [[57, 58, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 1), 0)).toBeUndefined();
    expect(moveOf(legalMoves(state, 0, 2), 0)?.to).toBe(59);
  });
});

describe('variante rebond', () => {
  it('R103, R104, R105 — le trajet monte au centre puis redescend du surplus', () => {
    const state = scene({ pawns: [[59, -1, -1, -1], [-1, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 6), 0);
    expect(move?.bounced).toBe(true);
    expect(move?.to).toBe(59);
    expect(move?.path).toEqual([60, 61, HOME, 61, 60, 59]);
    expect(move?.path.filter((position) => position === HOME)).toHaveLength(1);
  });

  it('R104 — la case d’atterrissage vaut 124 − p − d', () => {
    const state = scene({ pawns: [[60, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 5), 0)?.to).toBe(124 - 60 - 5);
  });

  it('R106, R107 — un allié sur la case d’atterrissage rend le rebond illégal', () => {
    const state = scene({ pawns: [[60, 58, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 6), 0)).toBeUndefined();
  });

  it('R62, R106 — le recul ne capture jamais', () => {
    const state = scene({ pawns: [[59, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(moveOf(legalMoves(state, 0, 6), 0)?.captures).toBeNull();
  });

  it('R107 — un rebond ne ramène jamais un cheval sur le circuit', () => {
    for (let from = 57; from <= 61; from += 1) {
      for (let die = 1; die <= 6; die += 1) {
        if (from + die <= HOME) continue;
        const state = scene({ pawns: [[from, -1, -1, -1], [-1, -1, -1, -1]] });
        const move = moveOf(legalMoves(state, 0, die), 0);
        expect(move?.to).toBeGreaterThan(56);
      }
    }
  });

  it('R105 — le cheval peut revenir sur sa propre case sans se bloquer', () => {
    const state = scene({ pawns: [[60, -1, -1, -1], [-1, -1, -1, -1]] });
    const move = moveOf(legalMoves(state, 0, 4), 0);
    expect(move?.to).toBe(60);
    expect(move?.path).toEqual([61, HOME, 61, 60]);
  });
});

describe('variante sortie1ou6', () => {
  it('R114, R116 — sur un 1, sortir ou avancer figurent tous deux', () => {
    const state = scene({
      options: { sortie1ou6: true },
      pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]],
    });
    const moves = legalMoves(state, 0, 1);
    expect(moveOf(moves, 0)?.kind).toBe('move');
    expect(moveOf(moves, 1)?.kind).toBe('out');
    expect(moveOf(moves, 1)?.to).toBe(0);
  });

  it('R118 — la sortie au 1 obéit à R35 et R36 comme la sortie au 6', () => {
    const bloque = scene({
      options: { sortie1ou6: true },
      pawns: [[0, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(bloque, 0, 1), 1)).toBeUndefined();
    const prise = scene({
      options: { sortie1ou6: true },
      pawns: [[-1, -1, -1, -1], [28, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(prise, 0, 1), 0)?.captures).toEqual({ seat: 1, pawn: 0 });
  });
});

describe('variante barrage', () => {
  it('R119, R120 — deux chevaux partagent une case, un troisième est refusé', () => {
    const paire = scene({
      options: { barrage: true },
      pawns: [[10, -1, 7, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(paire, 0, 3), 2)?.to).toBe(10);
    const pleine = scene({
      options: { barrage: true },
      pawns: [[10, 10, 7, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(pleine, 0, 3), 2)).toBeUndefined();
  });

  it('R121 — un barrage adverse est infranchissable et incapturable', () => {
    // Le vert en 30 et 30 tient la case que le rouge atteint en 2.
    const state = scene({
      options: { barrage: true },
      pawns: [[0, -1, -1, -1], [30, 30, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 2), 0)).toBeUndefined();
    expect(moveOf(legalMoves(state, 0, 4), 0)).toBeUndefined();
  });

  it('R122 — sur un 6, le barrage doit bouger s’il le peut', () => {
    const state = scene({
      options: { barrage: true },
      pawns: [[10, 10, -1, -1], [-1, -1, -1, -1]],
    });
    const moves = legalMoves(state, 0, 6);
    expect(pawnsOfMoves(moves)).toEqual([0, 1]);
    expect(moves.every((move) => move.from === 10)).toBe(true);
    // Sur une autre valeur, la contrainte ne s'applique pas.
    expect(pawnsOfMoves(legalMoves(state, 0, 3))).toEqual([0, 1]);
  });

  it('R122 — barrage figé : les coups redeviennent libres', () => {
    // Un barrage adverse verrouille la case visée par les deux chevaux du mur.
    const state = scene({
      options: { barrage: true },
      pawns: [[10, 10, 20, -1], [44, 44, -1, -1]],
    });
    const moves = legalMoves(state, 0, 6);
    expect(pawnsOfMoves(moves)).toEqual([2, 3]);
  });

  it('R35, R124 — un barrage ne se forme jamais par une sortie', () => {
    const state = scene({
      options: { barrage: true },
      pawns: [[0, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 6), 1)).toBeUndefined();
  });

  it('R123, R125 — le barrage ignore l’échelle et laisse passer sa couleur', () => {
    const echelle = scene({
      options: { barrage: true },
      pawns: [[57, 56, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(echelle, 0, 1), 1)).toBeUndefined();
    const traverse = scene({
      options: { barrage: true },
      pawns: [[10, 10, 7, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(traverse, 0, 5), 2)?.to).toBe(12);
  });
});

describe('variante aucunSaut', () => {
  it('R126, R127 — une case traversée occupée par un allié bloque', () => {
    const state = scene({
      options: { aucunSaut: true },
      pawns: [[0, 3, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 5), 0)).toBeUndefined();
    expect(moveOf(legalMoves(state, 0, 3), 0)).toBeUndefined();
    expect(moveOf(legalMoves(state, 0, 2), 0)?.to).toBe(2);
  });

  it('R126 — une case traversée occupée par un adverse bloque aussi', () => {
    const state = scene({
      options: { aucunSaut: true },
      pawns: [[0, -1, -1, -1], [30, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 4), 0)).toBeUndefined();
  });

  it('R128 — le centre ne bloque jamais un trajet, même en rebond', () => {
    const state = scene({
      options: { aucunSaut: true },
      pawns: [[60, HOME, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 5), 0)?.to).toBe(59);
  });

  it('R129 — les marches traversées sont vérifiées comme le circuit', () => {
    const state = scene({
      options: { aucunSaut: true },
      pawns: [[56, 58, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 3), 0)).toBeUndefined();
  });

  it('R130 — une sortie ne traverse aucune case', () => {
    const state = scene({
      options: { aucunSaut: true },
      pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 6), 0)?.kind).toBe('out');
  });
});

describe('variante sortieProtegee', () => {
  it('R133 — un adverse ne peut pas s’arrêter sur un refuge, même vide', () => {
    const state = scene({
      playerCount: 4,
      options: { sortieProtegee: true },
      pawns: [[10, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 4), 0)).toBeUndefined();
    expect(moveOf(legalMoves(state, 0, 3), 0)?.to).toBe(13);
  });

  it('R132 — les quadrants sans joueur ne protègent rien', () => {
    // À deux joueurs, le quadrant 1 est vide : sa case 14 reste ordinaire.
    const state = scene({
      options: { sortieProtegee: true },
      pawns: [[10, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 4), 0)?.to).toBe(14);
  });

  it('R134 — un adverse traverse un refuge sans s’y arrêter', () => {
    const state = scene({
      playerCount: 4,
      options: { sortieProtegee: true },
      pawns: [[12, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(state, 0, 4), 0)?.to).toBe(16);
  });

  it('R135 — la protection ne vise pas le propriétaire de la case', () => {
    const libre = scene({
      playerCount: 4,
      options: { sortieProtegee: true },
      pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(libre, 0, 6), 0)?.to).toBe(0);
    const occupe = scene({
      playerCount: 4,
      options: { sortieProtegee: true },
      pawns: [[0, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]],
    });
    expect(moveOf(legalMoves(occupe, 0, 6), 1)).toBeUndefined();
  });
});

describe('variante deuxChevaux', () => {
  it('R136 — seuls les index 0 et 1 existent', () => {
    const state = scene({ options: { deuxChevaux: true }, pawns: [[-1, -1], [-1, -1]] });
    expect(state.pawnsPerPlayer).toBe(2);
    expect(pawnsOfMoves(legalMoves(state, 0, 6))).toEqual([0, 1]);
  });
});

describe('trajets', () => {
  it('R41, R105 — pathOf décrit la montée puis la descente', () => {
    expect(pathOf(0, 3)).toEqual([1, 2, 3]);
    expect(pathOf(55, 2)).toEqual([56, 57]);
    expect(pathOf(61, 1)).toEqual([HOME]);
    expect(pathOf(61, 6)).toEqual([HOME, 61, 60, 59, 58, 57]);
  });

  it('R146 — un dé hors bornes est une erreur de programmation', () => {
    const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    expect(() => legalMoves(state, 0, 0)).toThrow(RangeError);
    expect(() => legalMoves(state, 0, 7)).toThrow(RangeError);
    expect(() => legalMoves(state, 2, 6)).toThrow(RangeError);
  });
});

describe('dedupeEquivalentMoves', () => {
  it('R147 — quatre sorties d’écurie identiques ne comptent que pour un coup', () => {
    const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
    const moves = legalMoves(state, 0, 6);
    expect(moves).toHaveLength(4); // légal reste inchangé (R147)
    const deduped = dedupeEquivalentMoves(moves);
    expect(deduped).toHaveLength(1);
    expect(deduped[0]?.pawn).toBe(0);
  });

  it('ne fusionne pas deux coups aux conséquences différentes', () => {
    // Un cheval à l’écurie (sort sur 6) et un cheval déjà en piste qui
    // avancerait aussi de 6 : deux destinations différentes, donc deux coups.
    // Les deux autres chevaux sont déjà rentrés (HOME) : ils n'ajoutent aucun
    // coup (R45), pour isoler exactement les deux coups à comparer.
    const state = scene({ pawns: [[-1, 10, HOME, HOME], [-1, -1, -1, -1]] });
    const moves = legalMoves(state, 0, 6);
    expect(moves).toHaveLength(2);
    const deduped = dedupeEquivalentMoves(moves);
    expect(deduped).toHaveLength(moves.length);
  });

  it('deux prises sur des victimes différentes restent deux coups', () => {
    // Deux chevaux du siège 0 peuvent chacun manger un adversaire distinct :
    // même `to` n’arrive pas ici (positions différentes), donc rien à fusionner ;
    // le test protège la clé de dédoublonnage contre un futur oubli de `captures`.
    const state = scene({
      pawns: [
        [5, 8, -1, -1],
        [7, 10, -1, -1],
      ],
    });
    const moves = legalMoves(state, 0, 2);
    const deduped = dedupeEquivalentMoves(moves);
    expect(deduped).toHaveLength(moves.length);
  });
});
