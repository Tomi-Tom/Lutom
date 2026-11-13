/**
 * Le carton du plateau : peint une fois, éclairé par la lucarne.
 *
 * La peinture coûte (un million de pixels passés un par un) : elle est gardée
 * en mémoire par orientation et par résolution, si bien que le salon, qui
 * déplie déjà le plateau, la paie à la place de la partie.
 */

import { useEffect, useRef, useState } from 'react';

import { useQualite } from '../lib/qualite/index.js';
import { eclairer, type Eclairage } from './lumiere.js';
import { peindrePlateau, POLICES_PLATEAU, type Cartes } from './peinture.js';

const memoire = new Map<string, Cartes>();

async function polices(): Promise<void> {
  if (typeof document === 'undefined' || document.fonts === undefined) return;
  const attente = Promise.all(POLICES_PLATEAU.map((f) => document.fonts.load(f).catch(() => null)));
  await Promise.race([attente, new Promise((r) => setTimeout(r, 2500))]);
}

/** Peint (ou retrouve) les cartes du plateau. */
export async function cartesDuPlateau(rotation: number, S: number, slots = 4): Promise<Cartes> {
  const cle = `${String(rotation)}:${String(S)}:${String(slots)}`;
  const deja = memoire.get(cle);
  if (deja !== undefined) return deja;
  await polices();
  const cartes = peindrePlateau(S, rotation, slots);
  memoire.set(cle, cartes);
  return cartes;
}

/**
 * `slots` : chevaux par joueur. En formule à deux chevaux, l'écurie ne peint
 * que deux logements : les deux vides ressemblaient à des chevaux sortis.
 */
export function Carton({ rotation, slots = 4 }: { rotation: number; slots?: number }) {
  const { palier, mouvement } = useQualite();
  const hote = useRef<HTMLDivElement>(null);
  const [pret, setPret] = useState(false);

  useEffect(() => {
    let annule = false;
    let lumiere: Eclairage | null = null;
    let boucle = 0;
    const S = palier === 'bas' ? 512 : 1024;
    const id = setTimeout(() => {
      void cartesDuPlateau(rotation, S, slots)
        .then((cartes) => {
          const h = hote.current;
          if (annule || h === null) return;
          h.replaceChildren();
          const c = document.createElement('canvas');
          c.className = 'carton-toile';
          c.width = c.height = S;
          h.append(c);
          lumiere = eclairer(c, cartes);
          lumiere.dessiner(0);
          setPret(true);
          // Splendide : le rayon frémit quand un nuage passe. Il bouge lentement :
          // 15 i/s suffisent, et laissent la main aux chevaux (mesuré : le rayon
          // à 30 i/s et 40 grains de poussière coûtaient 10 i/s, CPU ×4).
          if (palier === 'haut' && mouvement === 'plein' && lumiere.gl) {
            let dernier = 0;
            const pas = (t: number) => {
              boucle = requestAnimationFrame(pas);
              if (t - dernier < 66 || document.hidden) return;
              dernier = t;
              lumiere?.dessiner(t / 1000);
            };
            boucle = requestAnimationFrame(pas);
          }
        })
        .catch(() => undefined);
    }, 0);
    return () => {
      annule = true;
      clearTimeout(id);
      cancelAnimationFrame(boucle);
      lumiere?.liberer();
    };
  }, [rotation, palier, mouvement, slots]);

  return <div ref={hote} className="carton" data-pret={pret ? 'oui' : 'non'} aria-hidden="true" />;
}
