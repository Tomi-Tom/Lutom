/**
 * La tête de cheval de la boîte, de profil, regard à gauche.
 *
 * Dessinée dans une boîte de 100×100 : la même sert à l'écurie imprimée, au
 * couvercle de l'accueil et aux fiches. `chemin` en donne la version SVG.
 */

type Commande = ['M' | 'L', number, number] | ['Q', number, number, number, number] | ['C', number, number, number, number, number, number];

const TRACE: readonly Commande[] = [
  ['M', 62, 4],
  ['Q', 67, 13, 66, 22],
  ['C', 76, 27, 84, 41, 88, 58],
  ['C', 91, 72, 92, 86, 90, 98],
  ['L', 46, 98],
  ['C', 48, 86, 50, 76, 52, 68],
  ['C', 47, 64, 42, 63, 36, 64],
  ['C', 28, 66, 20, 66, 14, 63],
  ['C', 8, 60, 6, 54, 8, 49],
  ['C', 10, 44, 14, 40, 20, 35],
  ['C', 28, 28, 36, 20, 44, 14],
  ['C', 48, 11, 52, 10, 54, 10],
  ['Q', 56, 6, 62, 4],
];

/** Le cheval en `Path2D`, posé en (x, y), à l'échelle `k`, retourné si `miroir`. */
export function cheval(x = 0, y = 0, k = 1, miroir = false): Path2D {
  const p = new Path2D();
  const m = (a: number, b: number): [number, number] => [x + (miroir ? 100 - a : a) * k, y + b * k];
  for (const c of TRACE) {
    const [genre, ...n] = c as [string, number, number, number, number, number, number];
    if (genre === 'M') p.moveTo(...m(n[0], n[1]));
    else if (genre === 'L') p.lineTo(...m(n[0], n[1]));
    else if (genre === 'Q') p.quadraticCurveTo(...m(n[0], n[1]), ...m(n[2], n[3]));
    else p.bezierCurveTo(...m(n[0], n[1]), ...m(n[2], n[3]), ...m(n[4], n[5]));
  }
  p.closePath();
  return p;
}

/** Le même tracé, pour un attribut `d` de SVG (boîte 100×100). */
export const CHEVAL_D = `${TRACE.map((c) => `${c[0]}${c.slice(1).join(' ')}`).join(' ')}Z`;
