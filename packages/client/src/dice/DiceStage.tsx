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

import { useEffect, useState, type CSSProperties, type JSX } from 'react';

import { CssDice } from './CssDice.js';
import { DICE_HOST_ID, useDiceStage } from './useDiceStage.js';
import './dice.css';

/** Style en ligne portant des propriétés personnalisées, sans conversion forcée. */
type StyleWithVars = CSSProperties & Record<`--${string}`, string>;

/** Le coin de table réservé au dé, posé par l'écran de jeu (`data-de-ancre`). */
interface Anchor {
  left: number;
  top: number;
  side: number;
}

/**
 * Suit la place que la table réserve au dé, s'il y en a une.
 *
 * La scène vit à la racine (le canevas 3D ne doit jamais être reconstruit),
 * mais elle se pose là où la table l'attend : dans la colonne de droite en
 * 16:9, sur la bande d'action au téléphone — jamais sur le plateau. Le paquet
 * 3D se redimensionne sur l'évènement `resize` : on le lui envoie quand la
 * place change.
 */
function useAnchor(): Anchor | null {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  useEffect(() => {
    let observed: Element | null = null;
    const resize = new ResizeObserver(() => measure());
    const measure = (): void => {
      const node = document.querySelector('[data-de-ancre]');
      if (node !== observed) {
        if (observed !== null) resize.unobserve(observed);
        if (node !== null) resize.observe(node);
        observed = node;
      }
      if (node === null) {
        setAnchor((current) => (current === null ? current : null));
        return;
      }
      const box = node.getBoundingClientRect();
      const side = Math.round(Math.min(box.width, box.height));
      const next = {
        left: Math.round(box.left + (box.width - side) / 2),
        top: Math.round(box.top + (box.height - side) / 2),
        side,
      };
      setAnchor((current) =>
        current !== null &&
        current.left === next.left &&
        current.top === next.top &&
        current.side === next.side
          ? current
          : next,
      );
    };
    // L'ancre naît et meurt avec l'écran de jeu : on la cherche à chaque
    // changement du document, ce qui ne coûte qu'une requête.
    const mutations = new MutationObserver(measure);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      mutations.disconnect();
      resize.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // La boîte 3D relit la taille de son hôte sur `resize`.
  useEffect(() => {
    if (anchor === null) return;
    const id = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    return () => cancelAnimationFrame(id);
  }, [anchor?.side]);

  return anchor;
}

export function DiceStage(): JSX.Element {
  const { mode, phase, shot, timing, hostRef, settledMs } = useDiceStage();
  const anchor = useAnchor();

  // La couleur du camp irrigue toute la scène : halo, liseré, chiffre. On lit à
  // qui est le tour avant même d'avoir lu le nom. Le minutage vient du hook,
  // pour qu'il n'existe qu'une seule table de durées.
  const camp = shot?.camp;
  const style: StyleWithVars = {
    '--leave-ms': `${String(timing.leaveMs)}ms`,
    ...(anchor === null
      ? {}
      : {
          left: `${String(anchor.left)}px`,
          top: `${String(anchor.top)}px`,
          right: 'auto',
          bottom: 'auto',
          width: `${String(anchor.side)}px`,
          height: `${String(anchor.side)}px`,
        }),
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
      className={`dice-stage is-${phase} is-${mode}${shot?.cut === true ? ' is-cut' : ''}${anchor === null ? '' : ' is-anchored'}`}
      // Mesures : quel jet, posé en combien de temps, coupé ou non.
      data-roll-id={shot?.id}
      data-settled-ms={settledMs ?? undefined}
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

      {/* Le cube de repli sert aussi le jet 3D coupé : le canevas s'efface,
          et ce qu'on voit est posé sur la face du serveur. */}
      {shot !== null && (mode === 'css' || shot.cut) && (
        <CssDice key={`${String(shot.id)}-${shot.cut ? 'pose' : 'jet'}`} shot={shot} />
      )}

      {/* Le chiffre n'existe qu'une fois le dé posé : monté plus tôt, même
          transparent, il était déjà lu par les lecteurs d'écran. */}
      {shot !== null && (phase === 'reading' || phase === 'leaving') && (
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
