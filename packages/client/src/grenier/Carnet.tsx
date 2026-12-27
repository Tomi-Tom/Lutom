/**
 * Le carnet de la partie : ce qui vient de se passer, au crayon.
 *
 * Les annonces flottantes couvraient le siège d'en face (audit table, n° 5) :
 * ici, elles s'écrivent dans un carnet posé sur le plancher, à gauche du
 * plateau, et la ligne d'avant reste lisible. Le carnet suit la file
 * d'affichage — il écrit ce qu'on voit, au moment où on le voit.
 */

import { useEffect, useState } from 'react';

import type { GameEvent, RoomView } from '@lutom/engine';

import { CAMPS } from '../anim/tokens.js';
import { nameAtSeat, useStore } from '../lib/store.js';

interface Ligne {
  id: number;
  texte: string;
}

const LIGNES = 6;

/** Les dernières lignes du carnet, la plus récente d'abord. */
export function useLignes(room: RoomView): readonly Ligne[] {
  const beat = useStore((state) => state.beat);
  const game = useStore((state) => state.game);
  const roll = useStore((state) => state.roll);
  const [lignes, setLignes] = useState<Ligne[]>([{ id: 0, texte: 'On a ressorti la boîte.' }]);

  useEffect(() => {
    if (beat === null || beat.event.type === 'dice-rolled') return;
    const texte = phrase(beat.event, room, (seat) => game?.quadrants[seat] ?? seat);
    if (texte === null) return;
    setLignes((avant) => (avant[0]?.id === beat.id ? avant : [{ id: beat.id, texte }, ...avant].slice(0, LIGNES)));
    // `room` et `game` sont lus au vol : le carnet n'écrit qu'au battement.
  }, [beat]);

  // Le dé s'écrit quand il est **posé** dans le couvercle : écrit au battement,
  // « Tom fait 6 » se lisait ici pendant que le dé roulait encore.
  const settled = roll !== null && roll.settled ? roll : null;
  useEffect(() => {
    if (settled === null) return;
    const texte = `${nameAtSeat(room, settled.seat)} fait ${String(settled.value)}.`;
    const id = -settled.id;
    setLignes((avant) => (avant.some((ligne) => ligne.id === id) ? avant : [{ id, texte }, ...avant].slice(0, LIGNES)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une ligne par lancer posé
  }, [settled?.id]);

  return lignes;
}

export function Carnet({ room }: { room: RoomView }) {
  const lignes = useLignes(room);

  return (
    <aside className="carnet" aria-label="Le carnet de la partie">
      <ol>
        {lignes.map((ligne, rang) => (
          <li key={ligne.id} style={{ opacity: 1 - rang * 0.14 }}>
            {ligne.texte}
          </li>
        ))}
      </ol>
    </aside>
  );
}

function phrase(event: GameEvent, room: RoomView, quadrantOf: (seat: number) => number): string | null {
  const nom = (seat: number) => nameAtSeat(room, seat);
  const couleur = (seat: number) => (CAMPS[quadrantOf(seat)]?.label ?? '').toLowerCase();
  switch (event.type) {
    case 'dice-rolled':
      return null; // écrit à la pose du dé, voir plus haut
    case 'pawn-out':
      return `${nom(event.seat)} sort un cheval ${couleur(event.seat)}.`;
    case 'pawn-captured':
      return `${nom(event.by)} renvoie ${nom(event.seat)} à l’écurie. Vexé.`;
    case 'pawn-bounced':
      return `Rebond : ${String(event.overshoot)} de trop, il redescend.`;
    case 'pawn-home':
      return `${nom(event.seat)} rentre un cheval au centre !`;
    case 'extra-turn':
      return `Six ! ${nom(event.seat)} rejoue.`;
    case 'turn-cancelled':
      return `Troisième six : tour annulé.`;
    case 'turn-passed':
      return event.reason === 'timeout' ? `${nom(event.seat)} a trop traîné.` : `${nom(event.seat)} ne peut pas jouer.`;
    case 'game-end':
      return `${nom(event.winner)} gagne la course.`;
    case 'pawn-moved':
      return null;
  }
}
