/**
 * Une feuille de papier qui monte du bas : ce qui se consulte, à portée de
 * pouce. Elle se ferme par sa croix, le voile, un glissé vers le bas sur son
 * bord, ou le bouton « retour » du téléphone.
 */

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

export function Feuille({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: ReactNode }) {
  const feuille = useRef<HTMLDivElement>(null);
  const depart = useRef<number | null>(null);

  useEffect(() => {
    feuille.current?.focus({ preventScroll: true });
    const surTouche = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onFermer();
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [onFermer]);

  const bouger = (event: PointerEvent) => {
    if (depart.current === null || feuille.current === null) return;
    feuille.current.style.translate = `0 ${String(Math.max(0, event.clientY - depart.current))}px`;
  };
  const lacher = (event: PointerEvent) => {
    if (depart.current === null || feuille.current === null) return;
    const course = event.clientY - depart.current;
    depart.current = null;
    if (course > 70 && event.type === 'pointerup') onFermer();
    else feuille.current.style.translate = '';
  };

  return (
    <div className="pl-voile" onClick={(event) => event.target === event.currentTarget && onFermer()}>
      <div className="pl-feuille" role="dialog" aria-modal="true" aria-label={titre} ref={feuille} tabIndex={-1}>
        <header
          className="pl-feuille-tete"
          onPointerDown={(event) => {
            if ((event.target as Element).closest('button') !== null) return;
            depart.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={bouger}
          onPointerUp={lacher}
          onPointerCancel={lacher}
        >
          <h2>{titre}</h2>
          <button type="button" className="pl-croix" onClick={onFermer}>
            Fermer
          </button>
        </header>
        <div className="pl-feuille-corps">{children}</div>
      </div>
    </div>
  );
}
