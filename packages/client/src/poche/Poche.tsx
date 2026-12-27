/** Lutom au téléphone : la même application, d'autres écrans. */

import { useEffect, useRef } from 'react';

import { Accueil } from './Accueil.js';
import { Autour, robotLibre } from './Autour.js';
import { Partie } from './Partie.js';
import { Salon } from './Salon.js';
import { peindrePlancher } from '../grenier/plancher.js';
import { BOUTON, CHEVAUX } from '../grenier/sprites.gen.js';
import { goIci, useRoute } from '../lib/router.js';
import { useStore } from '../lib/store.js';
import { commencerIci } from '../local/index.js';
import type { PlaceLocale } from '../local/table.js';
import './poche.css';

/** Tenues par une référence : sans elle, le navigateur les redemanderait au réseau. */
const gardees: HTMLImageElement[] = [];

export function Poche() {
  const route = useRoute();
  const room = useStore((state) => state.room);
  const sol = useRef<HTMLCanvasElement>(null);

  // Le plancher arrive après la première image, comme dans la grande scène.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (sol.current !== null) peindrePlancher(sol.current, 0.25);
      } catch {
        // Sans canvas 2D (jsdom), le fond uni suffit.
      }
    }, 30);
    return () => clearTimeout(id);
  }, []);

  // Les chevaux arrivent avec l'accueil : la partie se joue ensuite sans réseau.
  useEffect(() => {
    if (gardees.length > 0) return;
    for (const sprite of [...CHEVAUX, BOUTON]) {
      const image = new Image();
      image.src = sprite.src;
      gardees.push(image);
    }
  }, []);

  return (
    <div className="poche">
      <canvas className="pl-sol" ref={sol} aria-hidden="true" />
      {room !== null ? (
        room.status === 'lobby' ? (
          <Salon room={room} />
        ) : (
          <Partie room={room} />
        )
      ) : route.name === 'ici' ? (
        <Autour />
      ) : (
        <Accueil
          initialCode={route.name === 'table' ? route.code : ''}
          onSeulIci={(nom, options) => {
            const places: PlaceLocale[] = [{ nom, robot: false }];
            while (places.length < 4) places.push({ nom: robotLibre(places), robot: true });
            commencerIci(places, options);
            goIci();
          }}
        />
      )}
    </div>
  );
}
