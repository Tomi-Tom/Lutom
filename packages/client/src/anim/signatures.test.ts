/**
 * Une signature tient dans le battement qui la porte.
 *
 * Les signatures de la refonte (docs/refonte/audits/lutom.md, section D) se
 * branchent sur la file d'évènements : `lib/queue.ts` monte l'évènement,
 * attend `HOLD[type]`, puis passe au suivant — et **démonte** ce qui était à
 * l'écran. Une animation plus longue que sa pose ne se voit donc jamais en
 * entier ; si elle démarre en transparence, elle ne se voit pas du tout.
 *
 * Constaté à l'écran le 14 septembre 2026, en local comme en ligne : la cloche
 * de départ s'ouvrait en ressort sur 720 ms de balancement dans un battement
 * de 380 ms. Trois captures rapprochées d'une sortie d'écurie ne montrent
 * aucune cloche — le DOM la portait, l'écran non. Le test de rendu
 * (`Board.render.test.tsx`) ne pouvait rien en dire : il vérifie la présence,
 * pas la durée.
 */
import { describe, expect, it } from 'vitest';

import {
  CLOCHE_BALANCEMENT_MS,
  CLOCHE_BARRIERE_MS,
  CLOCHE_ENTREE_MS,
  HOLD,
} from './tokens.js';

describe('la cloche de départ tient dans le battement de « pawn-out »', () => {
  it('l’entrée puis le balancement s’achèvent avant la fin de la pose', () => {
    expect(CLOCHE_ENTREE_MS + CLOCHE_BALANCEMENT_MS).toBeLessThanOrEqual(HOLD['pawn-out']);
  });

  it('la barrière du box aussi', () => {
    expect(CLOCHE_BARRIERE_MS).toBeLessThanOrEqual(HOLD['pawn-out']);
  });

  it('et l’entrée reste courte : c’est le balancement qu’on doit voir', () => {
    expect(CLOCHE_ENTREE_MS).toBeLessThan(CLOCHE_BALANCEMENT_MS / 2);
  });
});
