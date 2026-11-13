/**
 * L'ambiance : un feu de cheminée qui crépite, en boucle, très bas.
 *
 * **Coupée par défaut** (choix de Tom) : on l'allume avec l'interrupteur
 * « Ambiance », et le réglage se mémorise par appareil (`lutom.ambiance`). Le
 * volume de la collection s'y applique comme au reste : couper le son la
 * coupe aussi. Ses 73 Ko ne se téléchargent que si on l'allume.
 */

import { useEffect, useSyncExternalStore } from 'react';

import { ambiance } from './bruitages.js';

export const CLE_AMBIANCE = 'lutom.ambiance';

const abonnes = new Set<() => void>();

export function lireAmbiance(): boolean {
  try {
    return globalThis.localStorage?.getItem(CLE_AMBIANCE) === 'oui';
  } catch {
    return false;
  }
}

export function ecrireAmbiance(active: boolean): void {
  try {
    globalThis.localStorage?.setItem(CLE_AMBIANCE, active ? 'oui' : 'non');
  } catch {
    /* stockage refusé : le réglage vaut pour la session */
  }
  for (const abonne of abonnes) abonne();
}

function abonner(rappel: () => void): () => void {
  abonnes.add(rappel);
  return () => abonnes.delete(rappel);
}

/** Le réglage, et de quoi le changer. */
export function useReglageAmbiance(): [boolean, (active: boolean) => void] {
  const active = useSyncExternalStore(abonner, lireAmbiance, () => false);
  return [active, ecrireAmbiance];
}

/**
 * Fait tourner l'ambiance tant que le composant est monté, que le réglage le
 * permet et que l'onglet est visible.
 */
export function useAmbiance(): void {
  const [active] = useReglageAmbiance();
  useEffect(() => {
    const appliquer = (): void => ambiance(active && !document.hidden);
    appliquer();
    document.addEventListener('visibilitychange', appliquer);
    return () => {
      document.removeEventListener('visibilitychange', appliquer);
      ambiance(false);
    };
  }, [active]);
}
