/**
 * Le couvercle de la boîte, retourné à côté du plateau : c'est là qu'on jette
 * le dé. Un dé d'os jauni, l'as rouge, versé d'un cornet de cuir.
 *
 * Le dé ne décide de rien : le serveur a tiré la valeur (R25, D18). Il roule,
 * rebondit deux fois et se pose sur la face imposée — la rotation finale est
 * l'inverse exacte du placement de cette face. Il reste ensuite posé, comme un
 * vrai dé, jusqu'au jet suivant.
 *
 * La valeur ne s'écrit nulle part avant que le dé ne soit posé : le lecteur
 * d'écran l'apprend à l'arrêt, pas au départ.
 */

import { useEffect, useRef, useState } from 'react';

import { campAtSeat, nameAtSeat, useStore } from '../lib/store.js';
import { useQualite } from '../lib/qualite/index.js';

/** Points de chaque face, en cases d'une grille 3×3 numérotée de 0 à 8. */
const PIPS: Record<number, readonly number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** Rotation du cube (X, Y) qui présente la face au joueur. Faces opposées à 7. */
const FACE: Record<number, readonly [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };

/** Durée du jet : il tient dans la pose du dé, la lecture comprise. */
export const JET_MS = 620;

/** `depuis` : le côté d'où le dé est versé (-1 à gauche, 1 à droite, sous le pouce). */
export function Couvercle({ depuis = -1 }: { depuis?: 1 | -1 }) {
  const roll = useStore((state) => state.roll);
  // Le jet suit l'identifiant du lancer : l'objet change quand le dé se pose
  // (`settled`), et le relancer à ce moment-là referait rouler un dé posé.
  const rollId = roll?.id ?? null;
  const rollRef = useRef(roll);
  rollRef.current = roll;
  const room = useStore((state) => state.room);
  const game = useStore((state) => state.game);
  const { mouvement } = useQualite();
  const cube = useRef<HTMLDivElement>(null);
  const saut = useRef<HTMLDivElement>(null);
  const ombre = useRef<HTMLDivElement>(null);
  const cornet = useRef<HTMLDivElement>(null);
  const angle = useRef<[number, number]>([0, 0]);
  const [pose, setPose] = useState<{ id: number; value: number } | null>(null);
  const dernierJet = useRef(0);

  /** Le dé est posé : sa face a le droit d'exister ailleurs (étiquette, fiche). */
  const poser = (id: number, value: number): void => {
    setPose({ id, value });
    useStore.getState().settleRoll(id);
  };

  useEffect(() => {
    const roll = rollRef.current;
    if (roll === null) return;
    const c = cube.current;
    const [fx, fy] = FACE[roll.value] ?? [0, 0];
    setPose(null);
    if (c === null || typeof c.animate !== 'function') {
      poser(roll.id, roll.value);
      return;
    }
    const maintenant = performance.now();
    // Deuxième et troisième essai d'une même série : on a compris, plus court.
    const court = maintenant - dernierJet.current < 1300;
    dernierJet.current = maintenant;
    const duree = mouvement === 'reduit' ? 0 : court ? Math.round(JET_MS * 0.7) : JET_MS;
    const tours = 2 + (roll.id % 2);
    const fin: [number, number] = [fx + 360 * tours * (roll.id % 3 === 0 ? -1 : 1), fy + 360 * (1 + (roll.id % 2))];
    const depart = angle.current;
    angle.current = [((fin[0] % 360) + 360) % 360, ((fin[1] % 360) + 360) % 360];

    if (duree === 0) {
      c.style.transform = `rotateX(${String(fx)}deg) rotateY(${String(fy)}deg)`;
      c.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 120 });
      poser(roll.id, roll.value);
      return;
    }

    cornet.current?.animate(
      [
        { rotate: '-14deg', translate: '0 0' },
        { rotate: '-118deg', translate: '30px 20px', offset: 0.4 },
        { rotate: '-100deg', translate: '30px 20px', offset: 0.7 },
        { rotate: '-14deg', translate: '0 0' },
      ],
      { duration: duree * 0.9, easing: 'cubic-bezier(.4,.1,.4,1)' },
    );
    const x0 = 150 * depuis;
    saut.current?.animate(
      [
        { transform: `translate(${String(x0)}px,-120px) scale(1.25)`, offset: 0 },
        { transform: `translate(${String(x0 * 0.2)}px,0) scale(1)`, offset: 0.42 },
        { transform: `translate(${String(x0 * 0.1)}px,-30px) scale(1.04)`, offset: 0.58 },
        { transform: `translate(${String(x0 * 0.04)}px,0) scale(1)`, offset: 0.74 },
        { transform: `translate(${String(x0 * 0.015)}px,-8px) scale(1)`, offset: 0.86 },
        { transform: 'translate(0,0) scale(1)', offset: 1 },
      ],
      { duration: duree, easing: 'linear', fill: 'forwards' },
    );
    ombre.current?.animate(
      [
        { transform: `translate(${String(x0)}px,40px) scale(.6)`, opacity: 0.2 },
        { transform: `translate(${String(x0 * 0.2)}px,0) scale(1)`, opacity: 1, offset: 0.42 },
        { transform: `translate(${String(x0 * 0.1)}px,0) scale(.82)`, opacity: 0.6, offset: 0.58 },
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
      ],
      { duration: duree, easing: 'linear', fill: 'forwards' },
    );
    const anim = c.animate(
      [
        { transform: `rotateX(${String(depart[0])}deg) rotateY(${String(depart[1])}deg)` },
        {
          transform: `rotateX(${String(depart[0] + (fin[0] - depart[0]) * 0.8)}deg) rotateY(${String(depart[1] + (fin[1] - depart[1]) * 0.8)}deg)`,
          offset: 0.58,
        },
        { transform: `rotateX(${String(fin[0])}deg) rotateY(${String(fin[1])}deg)` },
      ],
      { duration: duree, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'forwards' },
    );
    const finir = () => {
      anim.cancel();
      c.style.transform = `rotateX(${String(fx)}deg) rotateY(${String(fy)}deg)`;
      poser(roll.id, roll.value);
    };
    anim.onfinish = finir;
    return () => {
      anim.onfinish = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- un jet par identifiant
  }, [rollId, mouvement]);

  const lanceur = roll === null ? null : { nom: nameAtSeat(room, roll.seat), camp: campAtSeat(game, roll.seat) };

  return (
    <div className="couvercle" data-pose={pose === null ? 'non' : 'oui'}>
      <div className="couvercle-rebord" />
      <div className="couvercle-plateau">
        <div className="de-saut" ref={saut}>
          <div className="de-ombre" ref={ombre} />
          <div className="de-incline">
            <div className="de-cube" ref={cube}>
              {[1, 6, 3, 4, 2, 5].map((face) => (
                <div key={face} className={`de-face de-face-${String(face)}`}>
                  {Array.from({ length: 9 }, (_, i) => (
                    <i key={i} className={PIPS[face]?.includes(i) ? 'oui' : undefined} />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="cornet" ref={cornet} aria-hidden="true">
          <i />
        </div>
      </div>
      {lanceur !== null && (
        <p className="couvercle-legende" style={{ ['--camp' as string]: lanceur.camp.color }}>
          <i className="couvercle-pastille" />
          {pose !== null ? `${lanceur.nom} : ${String(pose.value)}` : `${lanceur.nom} lance…`}
        </p>
      )}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {pose !== null && lanceur !== null ? `${lanceur.nom} fait ${String(pose.value)}` : ''}
      </p>
    </div>
  );
}
