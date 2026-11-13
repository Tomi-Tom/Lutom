/**
 * Le rendu de la scène : automatique, ou imposé par le joueur. Le choix
 * s'applique tout de suite et se retient d'une visite à l'autre (et d'un jeu
 * de la collection à l'autre : la clé est commune).
 */

import { NOMS, PALIERS, qualite, useQualite, type Choix } from '../lib/qualite/index.js';

export function ChoixRendu({ className = '' }: { className?: string }) {
  const { choix, palier } = useQualite();
  const options: { id: Choix; label: string }[] = [
    { id: 'auto', label: `Auto (${NOMS[palier]})` },
    ...PALIERS.map((id) => ({ id, label: NOMS[id] })),
  ];
  return (
    <label className={`choix-rendu ${className}`}>
      <span className="choix-rendu-titre">Rendu</span>
      <select
        value={choix}
        onChange={(event) => qualite().choisir(event.target.value as Choix)}
        aria-label="Qualité du rendu"
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
