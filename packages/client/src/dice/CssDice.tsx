/**
 * Le dé de repli : un cube en transformations CSS, sans WebGL.
 *
 * Ce n'est pas une roue de secours écrite « au cas où » : c'est le rendu servi
 * dès que la 3D est impossible, indésirable ou trop lente à démarrer. Il doit
 * donc être présentable, pas seulement fonctionnel.
 *
 * Son avantage sur la simulation physique est décisif : le résultat n'est pas
 * obtenu, il est *posé*. La rotation finale est l'inverse exacte du placement
 * de la face demandée (`faceSpin`), donc le cube ne peut pas s'arrêter sur
 * autre chose. Aucune vérification n'est nécessaire de ce côté.
 */

import type { CSSProperties, JSX } from 'react';

import type { DiceShot } from './useDiceStage.js';

/**
 * Style en ligne portant des propriétés personnalisées.
 *
 * `CSSProperties` ne connaît que les propriétés standard : ce type les étend
 * sans passer par une conversion forcée, que l'on s'interdit ici.
 */
type StyleWithVars = CSSProperties & Record<`--${string}`, string>;

/**
 * Position des points, en cases d'une grille 3×3 numérotée de 1 à 9.
 *
 * Disposition d'un vrai dé : le 2, le 3 et le 6 lisent en diagonale, le 5 a son
 * point central. C'est ce qui distingue un dé d'un carré à pastilles.
 */
const PIPS: Record<number, readonly number[]> = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

/** Les six faces, dans l'ordre où le CSS les colle sur le cube. */
const FACES: readonly number[] = [1, 6, 3, 4, 5, 2];

function Face({ value }: { value: number }): JSX.Element {
  const cells = PIPS[value] ?? PIPS[1] ?? [];
  return (
    <div className={`dice-face dice-face-${String(value)}`}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((cell) => (
        <span key={cell} className={cells.includes(cell) ? 'dice-pip' : 'dice-pip is-empty'} />
      ))}
    </div>
  );
}

/**
 * Le cube, monté à neuf à chaque jet.
 *
 * La clé portée par l'appelant est l'identifiant du lancer : c'est ce qui
 * relance l'animation même quand deux jets consécutifs donnent la même face.
 */
export function CssDice({ shot }: { shot: DiceShot }): JSX.Element {
  const { camp, spin, from, turns, spinMs } = shot;

  // Les propriétés personnalisées portent tout le jet : le CSS n'a plus qu'à
  // interpoler, et la face finale est déjà décidée ici.
  const style: StyleWithVars = {
    '--spin-ms': `${String(spinMs)}ms`,
    '--spin-x': `${String(spin.x)}deg`,
    '--spin-y': `${String(spin.y)}deg`,
    '--spin-z': `${String(spin.z)}deg`,
    '--turns': String(turns),
    '--from-x': `${String(from.x)}%`,
    '--from-y': `${String(from.y)}%`,
    '--laque': camp.color,
    '--laque-ombre': camp.shade,
    '--encre': camp.ink,
  };

  return (
    <div className={spinMs > 0 ? 'dice-css' : 'dice-css is-settled'} style={style}>
      <div className="dice-toss">
        <div className="dice-tilt">
          <div className="dice-cube">
            {FACES.map((value) => (
              <Face key={value} value={value} />
            ))}
          </div>
        </div>
      </div>
      <div className="dice-shadow" />
    </div>
  );
}
