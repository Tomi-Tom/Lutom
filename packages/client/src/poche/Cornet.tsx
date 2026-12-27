/**
 * Le cornet de cuir, sous le pouce : le geste de Lutom au téléphone.
 *
 * Un toucher le retourne et le dé part. On peut aussi le garder en main et le
 * secouer — il suit le doigt, il s'entend, il se sent — même pendant que les
 * autres jouent : si la main arrive alors qu'on le tient, le lâcher suffit.
 * Hors de son tour, le lâcher ne fait rien.
 *
 * Le mouvement s'écrit directement sur le nœud : rien ne passe par React.
 */

import { useEffect, useRef, useState, type PointerEvent } from 'react';

import { deSecoue } from '../audio/bruitages.js';
import { vibrer } from './telephone.js';

const COURSE = 34;
/** Un changement de sens compte pour une secousse au-delà de ce trajet. */
const SECOUSSE_PX = 9;
const SECOUSSE_MS = 130;

interface Prise {
  id: number;
  x: number;
  y: number;
  /** Dernier extrême du va-et-vient, et son sens. */
  pivot: number;
  sens: number;
  dernier: number;
}

export function Cornet({ pret, titre, detail, onLancer }: { pret: boolean; titre: string; detail: string; onLancer: () => void }) {
  const objet = useRef<HTMLSpanElement>(null);
  const prise = useRef<Prise | null>(null);
  const leve = useRef(-Infinity);
  const [tenu, setTenu] = useState(false);

  // La main arrive pendant qu'on secoue : le pouce le sent.
  useEffect(() => {
    if (pret && prise.current !== null) vibrer([14, 40, 14]);
  }, [pret]);

  const poser = (x: number, y: number) => {
    if (objet.current === null) return;
    objet.current.style.transform = x === 0 && y === 0 ? '' : `translate(${String(x)}px, ${String(y)}px) rotate(${String(x * 0.7)}deg)`;
  };

  const prendre = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    prise.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pivot: 0, sens: 0, dernier: 0 };
    setTenu(true);
    if (pret) vibrer(8);
  };

  const secouer = (event: PointerEvent) => {
    const p = prise.current;
    if (p === null || p.id !== event.pointerId) return;
    const dx = event.clientX - p.x;
    const dy = event.clientY - p.y;
    const borne = (v: number) => COURSE * Math.tanh(v / 60);
    poser(borne(dx), borne(dy));
    const axe = dx + dy;
    const sens = Math.sign(axe - p.pivot);
    if (sens !== p.sens && Math.abs(axe - p.pivot) > SECOUSSE_PX) {
      if (p.sens !== 0 && event.timeStamp - p.dernier > SECOUSSE_MS) {
        p.dernier = event.timeStamp;
        deSecoue();
        vibrer(10);
      }
      p.sens = sens;
      p.pivot = axe;
    } else if (sens === p.sens) {
      p.pivot = p.sens > 0 ? Math.max(p.pivot, axe) : Math.min(p.pivot, axe);
    }
  };

  const lacher = (event: PointerEvent) => {
    if (prise.current?.id !== event.pointerId) return;
    prise.current = null;
    leve.current = performance.now();
    setTenu(false);
    poser(0, 0);
    if (event.type === 'pointerup' && pret) {
      vibrer(16);
      onLancer();
    }
  };

  return (
    <button
      type="button"
      className="pl-cornet"
      data-pret={pret ? 'oui' : 'non'}
      data-tenu={tenu ? 'oui' : 'non'}
      aria-disabled={!pret}
      onPointerDown={prendre}
      onPointerMove={secouer}
      onPointerUp={lacher}
      onPointerCancel={lacher}
      // Clavier et lecteurs d'écran : un clic sans doigt. Celui qui suit le
      // lâcher est déjà compté.
      onClick={() => {
        if (pret && performance.now() - leve.current > 600) onLancer();
      }}
    >
      <span className="pl-cornet-objet" ref={objet} aria-hidden="true">
        <span className="cornet">
          <i />
        </span>
      </span>
      <span className="pl-cornet-mots">
        <b>{tenu && pret ? 'Lâchez !' : titre}</b>
        <small>{detail}</small>
      </span>
    </button>
  );
}
