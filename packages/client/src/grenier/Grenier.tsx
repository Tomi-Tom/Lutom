/**
 * Le grenier : la scène commune à l'accueil, au salon et à la table.
 *
 * Une seule pièce, une seule lumière, le plateau au même endroit d'un écran à
 * l'autre : l'accueil y pose le couvercle de la boîte, le salon y déplie le
 * plateau, la partie s'y joue. Rien ne bouge d'un écran à l'autre que ce qui
 * doit bouger.
 *
 * La scène est dessinée à une taille de référence et mise à l'échelle :
 *
 * - **paysage**, 1920×1080, sur ordinateur et téléphone couché ;
 * - **portrait**, 1080 de large et la hauteur qu'il faut, sur téléphone.
 *
 * Le plancher est peint une fois par palier (`plancher.ts`) ; le rai de
 * lumière dans l'air et la poussière sont des calques CSS ordinaires — pas de
 * `mix-blend-mode` plein écran, pas de `filter` recalculé à chaque image.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useQualite } from '../lib/qualite/index.js';
import { peindrePlancher, ZONE_PLANCHER } from './plancher.js';
import { PLATEAU, SCENE } from './scene.js';

export type Format = 'paysage' | 'portrait';

export interface Cadre {
  format: Format;
  /** Taille de la scène, en pixels de référence. */
  w: number;
  h: number;
  /** Pixels d'écran par pixel de scène. */
  k: number;
}

/** Largeur de référence de la scène en portrait. */
export const PORTRAIT_W = 1080;

/** Le plateau dans la scène portrait : 1000 px de côté, centré, sous le bandeau. */
export const PLATEAU_PORTRAIT = { cote: 1000, cx: 540, cy: 900 } as const;

function lireCadre(): Cadre {
  if (typeof window === 'undefined') return { format: 'paysage', w: SCENE.w, h: SCENE.h, k: 1 };
  const W = window.innerWidth;
  const H = window.innerHeight;
  // Portrait dès que l'écran est plus haut que large : un téléphone tenu droit
  // n'a que faire d'une scène 16:9 réduite à un timbre-poste.
  if (H > W * 1.05) {
    const h = Math.max(1700, Math.round((PORTRAIT_W * H) / W));
    return { format: 'portrait', w: PORTRAIT_W, h, k: W / PORTRAIT_W };
  }
  return { format: 'paysage', w: SCENE.w, h: SCENE.h, k: Math.min(W / SCENE.w, H / SCENE.h) };
}

const CadreContexte = createContext<Cadre>({ format: 'paysage', w: SCENE.w, h: SCENE.h, k: 1 });

/** Le cadre de la scène : format, taille de référence et échelle. */
export function useCadre(): Cadre {
  return useContext(CadreContexte);
}

/** Résolution du plancher par palier : une pénombre n'a pas besoin de plus. */
const ECHELLE_PLANCHER = { bas: 0.25, moyen: 0.4, haut: 0.5 } as const;

export function Grenier({ children, ecran }: { children: ReactNode; ecran: string }) {
  const [cadre, setCadre] = useState<Cadre>(lireCadre);
  const { palier, mouvement } = useQualite();
  const sol = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surTaille = () => setCadre(lireCadre());
    window.addEventListener('resize', surTaille);
    window.addEventListener('orientationchange', surTaille);
    return () => {
      window.removeEventListener('resize', surTaille);
      window.removeEventListener('orientationchange', surTaille);
    };
  }, []);

  // Le plancher se peint après la première image : l'écran apparaît d'abord
  // sur le fond uni, le bois arrive dans la foulée.
  useEffect(() => {
    const id = setTimeout(() => {
      const c = sol.current;
      if (c === null) return;
      try {
        peindrePlancher(c, ECHELLE_PLANCHER[palier]);
      } catch {
        // Sans canvas 2D (jsdom), le fond uni suffit.
      }
    }, 30);
    return () => clearTimeout(id);
  }, [palier]);

  const W = typeof window === 'undefined' ? cadre.w : window.innerWidth;
  const H = typeof window === 'undefined' ? cadre.h : window.innerHeight;
  const dx = (W - cadre.w * cadre.k) / 2;
  const dy = cadre.format === 'portrait' ? 0 : (H - cadre.h * cadre.k) / 2;

  // En portrait, le plancher suit le plateau, plus grand et plus bas, et
  // couvre toute la hauteur de la scène.
  const portrait = cadre.format === 'portrait';
  const sk = portrait ? Math.max(PLATEAU_PORTRAIT.cote / PLATEAU.cote, (cadre.h * 1.02) / ZONE_PLANCHER.h) : 1;
  const sx = portrait ? PLATEAU_PORTRAIT.cx - PLATEAU.cx * sk : 0;
  const syVoulu = PLATEAU_PORTRAIT.cy - PLATEAU.cy * sk;
  const sy = portrait
    ? Math.max(cadre.h - (ZONE_PLANCHER.y + ZONE_PLANCHER.h) * sk, Math.min(syVoulu, -ZONE_PLANCHER.y * sk))
    : 0;

  const poussieres = useMemo(() => grainsDePoussiere(palier === 'haut' ? 28 : palier === 'moyen' ? 12 : 0), [palier]);

  return (
    <CadreContexte.Provider value={cadre}>
      <div
        className="grenier"
        data-format={cadre.format}
        data-ecran={ecran}
        data-haut={cadre.h >= 2150 ? 'oui' : 'non'}
        data-mouvement-local={mouvement}
      >
        <div
          className="grenier-scene"
          style={{
            width: cadre.w,
            height: cadre.h,
            transform: `translate(${String(dx)}px, ${String(dy)}px) scale(${String(cadre.k)})`,
          }}
        >
          <div
            className="grenier-sol"
            aria-hidden="true"
            style={{ transform: `translate(${String(sx)}px, ${String(sy)}px) scale(${String(sk)})` }}
          >
            <canvas
              ref={sol}
              style={{ left: ZONE_PLANCHER.x, top: ZONE_PLANCHER.y, width: ZONE_PLANCHER.w, height: ZONE_PLANCHER.h }}
            />
          </div>
          {children}
          <div
            className="grenier-air"
            aria-hidden="true"
            style={{ transform: `translate(${String(sx)}px, ${String(sy)}px) scale(${String(sk)})` }}
          >
            <div className="grenier-rai" />
            {poussieres.map((p, i) => (
              <i
                key={i}
                className="grenier-poussiere"
                style={{
                  left: p.x,
                  top: p.y,
                  ['--d' as string]: `${p.d.toFixed(1)}s`,
                  ['--o' as string]: p.o.toFixed(2),
                  animationDelay: `${(-p.retard).toFixed(1)}s`,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </CadreContexte.Provider>
  );
}

/** Des grains de poussière dans le rayon : une position le long de l'axe, un écart à l'axe. */
function grainsDePoussiere(n: number) {
  const out: { x: number; y: number; d: number; o: number; retard: number }[] = [];
  let graine = 7;
  const alea = () => {
    graine = (graine * 16807) % 2147483647;
    return graine / 2147483647;
  };
  for (let i = 0; i < n; i += 1) {
    const a = alea() * 1.6 - 0.8;
    const d = (alea() - 0.5) * 0.42;
    const bx = 0.46 + a * 0.912 + d * 0.41;
    const by = 0.55 - a * 0.41 + d * 0.912;
    out.push({
      x: PLATEAU.cx + (bx - 0.5) * PLATEAU.cote,
      y: PLATEAU.cy + (0.5 - by) * PLATEAU.cote * 0.9 - 60 - alea() * 160,
      d: 14 + alea() * 18,
      o: 0.25 + alea() * 0.55,
      retard: alea() * 20,
    });
  }
  return out;
}
