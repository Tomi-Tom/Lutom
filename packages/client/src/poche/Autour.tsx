/**
 * Autour d'un seul téléphone : qui joue, combien de temps, et c'est parti.
 * Les prénoms restent sur l'appareil d'une fois sur l'autre.
 */

import { useState } from 'react';

import { BOT_STYLES } from '@lutom/engine';

import { campOf } from '../anim/tokens.js';
import { CHEVAUX } from '../grenier/sprites.gen.js';
import { goHome } from '../lib/router.js';
import { commencerIci } from '../local/index.js';
import { garderTablee, tableeGardee } from '../local/memoire.js';
import type { PlaceLocale } from '../local/table.js';
import { previewQuadrants } from '../screens/Lobby.js';
import { Regle } from './Regle.js';
import { vibrer } from './telephone.js';

const ROBOTS = Object.keys(BOT_STYLES);

export function robotLibre(places: readonly PlaceLocale[]): string {
  return ROBOTS.find((nom) => !places.some((place) => place.nom === nom)) ?? 'Robot';
}

/** Chacun un nom, et jamais deux fois le même : c'est lui qui dit à qui c'est. */
export function nommer(places: readonly PlaceLocale[]): PlaceLocale[] {
  const pris = new Set<string>();
  return places.map((place, rang) => {
    const voulu = place.nom.trim() === '' ? `Joueur ${String(rang + 1)}` : place.nom.trim();
    let nom = voulu;
    for (let n = 2; pris.has(nom); n += 1) nom = `${voulu} ${String(n)}`;
    pris.add(nom);
    return { ...place, nom };
  });
}

export function Autour() {
  const [{ places, options }, setTablee] = useState(tableeGardee);
  const quadrants = previewQuadrants(places.length);
  const poser = (suite: PlaceLocale[]) => setTablee({ places: suite, options });
  const personnes = places.filter((place) => !place.robot).length;

  const lancer = () => {
    vibrer(16);
    garderTablee({ places, options });
    commencerIci(nommer(places), options);
  };

  return (
    <main className="pl-salon pl-autour">
      <header className="pl-salon-tete">
        <button type="button" className="pl-bouton-papier" onClick={goHome}>
          Retour
        </button>
        <h1>Un seul téléphone</h1>
      </header>

      <ul className="pl-places">
        {places.map((place, rang) => {
          const quadrant = quadrants[rang] ?? rang;
          const camp = campOf(quadrant);
          return (
            <li key={rang} className="pl-place" style={{ ['--camp' as string]: camp.color }}>
              <img src={CHEVAUX[quadrant]?.src} alt="" />
              {place.robot ? (
                <span className="pl-place-nom">
                  {place.nom}
                  <small>{camp.label}, robot</small>
                </span>
              ) : (
                <input
                  value={place.nom}
                  maxLength={12}
                  placeholder={`Joueur ${String(rang + 1)}`}
                  aria-label={`Prénom du joueur ${String(rang + 1)}, ${camp.label.toLowerCase()}`}
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                  spellCheck={false}
                  onChange={(event) => poser(places.map((p, i) => (i === rang ? { ...p, nom: event.target.value } : p)))}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    const champs = [...document.querySelectorAll<HTMLInputElement>('.pl-place input')];
                    const suivant = champs[champs.indexOf(event.currentTarget) + 1];
                    if (suivant === undefined) event.currentTarget.blur();
                    else suivant.focus();
                  }}
                />
              )}
              {places.length > 2 && (
                <button type="button" onClick={() => poser(places.filter((_, i) => i !== rang))} aria-label={`Retirer ${place.nom === '' ? `le joueur ${String(rang + 1)}` : place.nom}`}>
                  Retirer
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {places.length < 4 && (
        <div className="pl-ajouts">
          <button type="button" className="pl-bouton-papier" onClick={() => poser([...places, { nom: '', robot: false }])}>
            Quelqu’un en plus
          </button>
          <button type="button" className="pl-bouton-papier" onClick={() => poser([...places, { nom: robotLibre(places), robot: true }])}>
            Un robot en plus
          </button>
        </div>
      )}

      <Regle options={options} editable onChange={(suite) => setTablee({ places, options: suite })} />

      <footer className="pl-depart">
        <button type="button" className="pl-lancer" disabled={personnes === 0} onClick={lancer}>
          {personnes === 0 ? 'Il faut quelqu’un' : 'Lancer la partie'}
        </button>
      </footer>
    </main>
  );
}
