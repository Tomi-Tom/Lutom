/** Combien de temps, et quelles règles de la maison : trois cartes, et le détail replié. */

import type { RoomOptions } from '@lutom/engine';

import { FORMULES, formuleActive } from '../anim/formules.js';
import { OPTION_COPY } from '../anim/tokens.js';
import { VariantToggle } from '../screens/Lobby.js';
import { Feuille } from './Feuille.js';
import { useTiroir, vibrer } from './telephone.js';

export function Regle({ options, editable, onChange }: { options: RoomOptions; editable: boolean; onChange: (options: RoomOptions) => void }) {
  const active = formuleActive(options);
  const tiroir = useTiroir<'regles'>();
  return (
    <section className="pl-regle" aria-label="La règle de la maison">
      <div className="pl-formules" role="group" aria-label="Combien de temps ?">
        {FORMULES.map((formule) => (
          <button
            key={formule.id}
            type="button"
            className="pl-formule"
            aria-pressed={active?.id === formule.id}
            disabled={!editable}
            onClick={() => {
              vibrer(8);
              onChange(formule.options);
            }}
          >
            <b>{formule.nom}</b>
            <small>{formule.duree}</small>
          </button>
        ))}
      </div>
      <button type="button" className="pl-regler" onClick={() => tiroir.ouvrir('regles')}>
        <span>{active === null ? 'Réglage à votre main' : active.hint}</span>
        <b>{editable ? 'Régler' : 'Lire'}</b>
      </button>
      {tiroir.ouvert === 'regles' && (
        <Feuille titre="Les règles de la maison" onFermer={() => tiroir.fermer()}>
          {!editable && <p>Seul l’hôte peut les changer. Elles se figent au lancement.</p>}
          <div className="pl-variantes">
            {OPTION_COPY.map((copy) => (
              <VariantToggle key={copy.id} id={copy.id} label={copy.label} hint={copy.hint} options={options} editable={editable} onChange={onChange} />
            ))}
          </div>
        </Feuille>
      )}
    </section>
  );
}
