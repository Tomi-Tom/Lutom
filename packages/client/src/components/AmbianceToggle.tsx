/**
 * L'interrupteur « Ambiance », posé à côté du bouton de son du cadre commun.
 *
 * Il porte aussi la boucle elle-même : tant qu'il est à l'écran (salon,
 * table), le feu crépite si on l'a allumé. Habillage minimal, repris du bouton
 * « Quitter » : la refonte artistique s'en chargera.
 */

import { useAmbiance, useReglageAmbiance } from '../audio/ambiance.js';
import { eveillerSons } from '../audio/bruitages.js';

export function AmbianceToggle() {
  useAmbiance();
  const [active, regler] = useReglageAmbiance();
  return (
    <button
      type="button"
      aria-pressed={active}
      title={active ? 'Couper le feu de cheminée' : 'Allumer un feu de cheminée, très bas'}
      onClick={() => {
        // Dans le geste même : si c'est le premier appui, le contexte s'ouvre ici.
        eveillerSons();
        regler(!active);
      }}
      className="bouton-papier bouton-ambiance"
    >
      Ambiance {active ? 'oui' : 'non'}
    </button>
  );
}
