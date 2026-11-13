/**
 * Le grenier : où est posé le plateau, d'où vient la lumière.
 *
 * Un mercredi de pluie, la boîte de jeux est ouverte sur le plancher, dans le
 * rayon de la lucarne. Le rayon entre par la gauche, en biais, coupé par
 * l'ombre du meneau et de la traverse ; ailleurs, le jour gris de la pluie.
 *
 * Ce fichier est la seule source de cette lumière : le plateau (WebGL), le
 * plancher (peint une fois) et le rai dans l'air (CSS) la lisent tous ici,
 * pour que le rayon tombe au même endroit sur les trois.
 */

/** La scène de référence, en 16:9. Tout le décor est dessiné à cette taille. */
export const SCENE = { w: 1920, h: 1080 } as const;

/**
 * Le plateau dans la scène : côté, centre, inclinaison et perspective.
 *
 * Il occupe 81 % de la hauteur à plat ; incliné de 20°, il en prend 78 %.
 */
export const PLATEAU = { cote: 880, cx: 960, cy: 552, inclinaison: 20, perspective: 2500 } as const;

/** Perspective rapportée au côté du plateau : elle suit sa taille. */
export const PERSPECTIVE_RELATIVE = PLATEAU.perspective / PLATEAU.cote;

/**
 * Masque du rayon de la lucarne, en coordonnées d'écran du plateau : `x` de
 * gauche à droite, `y` de bas en haut, de 0 à 1. Le rayon est fixe dans la
 * pièce : il ne tourne pas avec le plateau quand on change de camp.
 */
const AXE = (() => {
  const l = Math.hypot(1, 0.45);
  return [1 / l, -0.45 / l] as const;
})();
const NORMALE = [-AXE[1], AXE[0]] as const;
const CENTRE = [0.46, 0.55] as const;

function douce(e0: number, e1: number, v: number): number {
  const k = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
}

export function rayon(x: number, y: number, t = 0): number {
  const dx = x - CENTRE[0];
  const dy = y - CENTRE[1];
  const d = dx * NORMALE[0] + dy * NORMALE[1];
  const a = dx * AXE[0] + dy * AXE[1];
  let m = douce(0.31, 0.22, Math.abs(d));
  if (Math.abs(d - 0.035) < 0.013) m *= 0.3; // meneau de la lucarne
  if (Math.abs(a + 0.16) < 0.015) m *= 0.3; // traverse
  return m * (0.9 + 0.1 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1));
}

/** Le même masque, en GLSL, pour le plateau éclairé. */
export const RAYON_GLSL = `
float keyMask(vec2 uv,float t){
  vec2 p=vec2(uv.x,1.-uv.y)-vec2(${CENTRE[0].toFixed(3)},${CENTRE[1].toFixed(3)});
  vec2 ax=normalize(vec2(1.,-.45));vec2 nx=vec2(-ax.y,ax.x);
  float d=dot(p,nx),a=dot(p,ax);
  float m=1.-smoothstep(.22,.31,abs(d));
  m*=1.-.7*(1.-smoothstep(.0,.013,abs(d-.035)));
  m*=1.-.7*(1.-smoothstep(.0,.015,abs(a+.16)));
  return m*(.9+.1*sin(t*.37)*sin(t*.13+1.));
}`;

/** Lumière de la lucarne (chaude) et jour de pluie (froid), en linéaire. */
export const LUMIERE = {
  cle: [1.22, 1.08, 0.86] as const,
  ambiance: [0.36, 0.37, 0.41] as const,
  relief: 5,
};

/**
 * Projection d'un point du plateau vers l'écran.
 *
 * Coordonnées en unités de plateau (0..100, comme le moteur), centre en 50.
 * `h` est une hauteur au-dessus du carton, dans les mêmes unités. Le résultat
 * est dans le même repère, plateau à plat : c'est celui du calque des pions,
 * qui n'est pas incliné.
 */
export interface Projete {
  x: number;
  y: number;
  /** Facteur d'échelle de la perspective à cet endroit. */
  s: number;
}

const COS = Math.cos((PLATEAU.inclinaison * Math.PI) / 180);
const SIN = Math.sin((PLATEAU.inclinaison * Math.PI) / 180);
const P = PERSPECTIVE_RELATIVE * 100;

export function projeter(x: number, y: number, h = 0): Projete {
  const u = x - 50;
  const v = y - 50;
  const yy = v * COS - h * SIN;
  const z = v * SIN + h * COS;
  const s = P / (P - z);
  return { x: 50 + u * s, y: 50 + yy * s, s };
}
