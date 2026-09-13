/**
 * La scène du dé : son coin de table, le jet, la valeur.
 *
 * Montée une seule fois à la racine de l'application, y compris sur l'accueil :
 * le canevas 3D coûte cher à construire, et il ne doit pas le faire au moment
 * précis où le premier joueur lance. Elle reste donc toujours présente, opaque
 * à zéro quand il ne se passe rien — jamais en `display: none`, qui mettrait
 * son `clientWidth` à zéro et casserait la boîte 3D.
 *
 * Elle ne capte aucun clic : la table dessous continue d'exister.
 */

import type { CSSProperties, JSX } from 'react';

import { CssDice } from './CssDice.js';
import { DICE_HOST_ID, useDiceStage } from './useDiceStage.js';
import './dice.css';

/** Style en ligne portant des propriétés personnalisées, sans conversion forcée. */
type StyleWithVars = CSSProperties & Record<`--${string}`, string>;

export function DiceStage(): JSX.Element {
  const { mode, phase, shot, timing, hostRef } = useDiceStage();

  // La couleur du camp irrigue toute la scène : halo, liseré, chiffre. On lit à
  // qui est le tour avant même d'avoir lu le nom. Le minutage vient du hook,
  // pour qu'il n'existe qu'une seule table de durées.
  const camp = shot?.camp;
  const style: StyleWithVars = {
    '--leave-ms': `${String(timing.leaveMs)}ms`,
    ...(camp === undefined
      ? {}
      : {
          '--camp': camp.color,
          '--camp-shade': camp.shade,
          '--camp-glow': camp.glow,
          '--camp-ink': camp.ink,
        }),
  };

  return (
    <div
      className={`dice-stage is-${phase} is-${mode}`}
      // La valeur est annoncée une fois posée : lue plus tôt, elle dirait le
      // résultat avant que le dé ne l'ait montré.
      aria-live="polite"
      aria-atomic="true"
      style={style}
    >
      {/* Plus de voile. Il assombrissait et floutait l'écran entier pendant
          chaque jet : 1,5 s × 497 jets, soit 12,4 minutes par partie sans voir
          le plateau, pour montrer un chiffre que le serveur avait déjà tiré.
          Le dé a maintenant son coin de table — le même à chaque jet — et la
          partie continue de se lire pendant qu'il roule. */}
      <div className="dice-halo" />

      {/* Le noeud d'accueil du canevas 3D ne quitte jamais le document, même
          en mode repli : le paquet lit son `clientWidth` à la construction. */}
      <div id={DICE_HOST_ID} ref={hostRef} className="dice-host" />

      {shot !== null && mode === 'css' && <CssDice key={shot.id} shot={shot} />}

      {shot !== null && (
        <div className="dice-readout">
          <div className="dice-numeral" key={shot.id}>
            {shot.value}
          </div>
          <div className="dice-caption">
            <span className="dice-camp">{shot.camp.label}</span>
            {/* R27 : le rang compte tous les lancers du tour, tentatives de
                sortie comme relances sur 6. On l'annonce donc sans le nommer. */}
            {shot.rerollIndex > 0 && (
              <span className="dice-attempt">{`${String(shot.rerollIndex + 1)}ᵉ lancer`}</span>
            )}
          </div>
          <p className="sr-only">{`${shot.camp.label} lance un ${String(shot.value)}`}</p>
        </div>
      )}
    </div>
  );
}
