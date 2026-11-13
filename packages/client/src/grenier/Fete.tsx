/**
 * Les grands moments, en plein écran : un cheval qui rentre au centre, et la
 * course gagnée.
 *
 * Ils claquent — un tampon qui frappe, la tête du cheval qui surgit, des
 * confettis de papier découpé — et ils tiennent **dans le battement** qui les
 * porte : la file attend la fin de la pose avant de passer à la suite, donc le
 * jeu attend la fin de la fête. Ils ne captent aucun clic.
 *
 * Mouvement réduit : la fête est montrée directement dans son état final,
 * immobile, le temps du battement.
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { CAMPS, HOLD, prefersReducedMotion, REDUCED_TEMPO } from '../anim/tokens.js';
import { useQualite } from '../lib/qualite/index.js';
import { nameAtSeat, useStore } from '../lib/store.js';
import { CHEVAL_D } from './silhouette.js';

interface Moment {
  id: number;
  genre: 'rentre' | 'victoire';
  quadrant: number;
  nom: string;
  /** Durée totale, en millisecondes. */
  duree: number;
}

/** Un souffle avant la fin du battement : la fête est finie quand la file repart. */
const MARGE_MS = 40;

export function Fete() {
  const beat = useStore((state) => state.beat);
  const { palier, mouvement } = useQualite();
  const [moment, setMoment] = useState<Moment | null>(null);
  const hote = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (beat === null) return;
    const event = beat.event;
    if (event.type !== 'pawn-home' && event.type !== 'game-end') return;
    const { game, room } = useStore.getState();
    const seat = event.type === 'pawn-home' ? event.seat : event.winner;
    const genre = event.type === 'pawn-home' ? 'rentre' : 'victoire';
    // Le battement est raccourci en mouvement réduit (la file joue au quart) :
    // l'état final reste alors posé un peu plus longtemps, le temps de le lire.
    const tempo = prefersReducedMotion() ? REDUCED_TEMPO : 1;
    const duree = tempo < 1 ? 700 : Math.max(300, HOLD[event.type] * tempo - MARGE_MS);
    setMoment({ id: beat.id, genre, quadrant: game?.quadrants[seat] ?? seat, nom: nameAtSeat(room, seat), duree });
    const id = setTimeout(() => setMoment((m) => (m?.id === beat.id ? null : m)), duree);
    return () => clearTimeout(id);
  }, [beat]);

  // Confettis et secousse : seulement avec du mouvement, et pas en Économie.
  useEffect(() => {
    if (moment === null || mouvement === 'reduit') return;
    const plateau = document.querySelector<HTMLElement>('.table-plateau');
    plateau?.animate(
      [
        { translate: '0 0' },
        { translate: '-6px 4px' },
        { translate: '5px -3px' },
        { translate: '-3px 2px' },
        { translate: '0 0' },
      ],
      { duration: 220, easing: 'ease-out', delay: 90 },
    );
    const h = hote.current;
    if (h === null || palier === 'bas') return;
    const n = (moment.genre === 'victoire' ? 70 : 34) * (palier === 'haut' ? 1 : 0.45);
    const couleurs = CAMPS.map((camp) => camp.color);
    const morceaux: HTMLElement[] = [];
    for (let i = 0; i < n; i += 1) {
      const e = document.createElement('i');
      e.className = 'confetti';
      e.style.background = i % 3 === 0 ? (CAMPS[moment.quadrant]?.color ?? '#B8432F') : couleurs[i % 4] ?? '#B8432F';
      h.append(e);
      morceaux.push(e);
      const pluie = moment.genre === 'victoire' && i % 2 === 0;
      const a = Math.random() * Math.PI * 2;
      const v = 380 + Math.random() * 520;
      const x0 = pluie ? (Math.random() - 0.5) * 1800 : 0;
      const y0 = pluie ? -620 : 0;
      const x1 = pluie ? x0 + (Math.random() - 0.5) * 300 : Math.cos(a) * v;
      const y1 = pluie ? 560 : Math.sin(a) * v * 0.7 + 260;
      const r = (Math.random() - 0.5) * 1440;
      e.animate(
        [
          { transform: `translate(${String(x0)}px, ${String(y0)}px) rotate(0deg) scale(${pluie ? 1 : 0.4})`, opacity: 1 },
          { transform: `translate(${String((x0 + x1) / 2)}px, ${String(pluie ? (y0 + y1) / 2 : y1 - 260 - v * 0.25)}px) rotate(${String(r / 2)}deg) scale(1)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${String(x1)}px, ${String(y1)}px) rotate(${String(r)}deg) scale(1)`, opacity: 0 },
        ],
        { duration: moment.duree * (0.8 + Math.random() * 0.2), easing: 'cubic-bezier(.2,.7,.4,1)', delay: Math.random() * 120, fill: 'forwards' },
      );
    }
    return () => {
      for (const e of morceaux) e.remove();
    };
  }, [moment, palier, mouvement]);

  if (moment === null) return <div className="fete" ref={hote} aria-hidden="true" />;

  const camp = CAMPS[moment.quadrant] ?? CAMPS[0];
  const style = {
    '--d': `${String(moment.duree)}ms`,
    '--camp': camp?.color,
    '--camp-fonce': camp?.shade,
    '--camp-encre': camp?.ink,
  } as CSSProperties;

  return (
    <div className={`fete fete-${moment.genre} fete-active`} ref={hote} aria-hidden="true" style={style} key={moment.id}>
      <div className="fete-eclat" />
      <svg className="fete-rayons" viewBox="-100 -100 200 200">
        {Array.from({ length: 18 }, (_, i) => (
          <path key={i} d="M0 -34 L4 -96 L-4 -96Z" transform={`rotate(${String(i * 20)})`} />
        ))}
      </svg>
      {moment.genre === 'rentre' ? (
        <>
          <svg className="fete-cheval" viewBox="0 0 100 100">
            <path d={CHEVAL_D} className="fete-cheval-aplat" />
            <path d={CHEVAL_D} className="fete-cheval-trait" transform="translate(1.6 1.1)" />
            <circle cx="40.6" cy="31" r="2.6" className="fete-cheval-oeil" />
          </svg>
          <div className="fete-tampon">
            Au centre !<small>{moment.nom} rentre un cheval</small>
          </div>
        </>
      ) : (
        <>
          <svg className="fete-cocarde" viewBox="-100 -100 200 240">
            <path d="M-34 40 L-62 150 L-38 132 L-22 160 L-6 50Z" className="fete-ruban" />
            <path d="M34 40 L62 150 L38 132 L22 160 L6 50Z" className="fete-ruban" />
            {Array.from({ length: 24 }, (_, i) => (
              <ellipse key={i} rx="16" ry="62" transform={`rotate(${String(i * 15)}) translate(0 -38)`} className="fete-petale" />
            ))}
            <circle r="48" className="fete-coeur" />
            <text y="16" textAnchor="middle" className="fete-chiffre">
              1
            </text>
          </svg>
          <div className="fete-banniere">
            {moment.nom}
            <small>gagne la course !</small>
          </div>
        </>
      )}
    </div>
  );
}
