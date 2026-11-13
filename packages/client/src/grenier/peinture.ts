/**
 * Le plateau en carton imprimé, peint une fois au canvas.
 *
 * Trois cartes de même taille : la couleur (l'impression), le relief (fibres
 * du carton, pliure, usure) et la brillance (l'encre luit un peu, le carton
 * pas). Le shader de `lumiere.ts` les éclaire ; sans WebGL, la couleur seule
 * suffit à jouer.
 *
 * L'impression est faite *dans le sens du joueur* : la rotation qui amène le
 * camp local en bas est appliquée ici, aux coordonnées, et les légendes sont
 * écrites droites. Le plateau se repeint donc si le camp local change — une
 * fois par partie.
 *
 * Toute la géométrie vient du moteur (`caseXY`, `ladderXY`, `stableXY`) :
 * aucune case n'est inventée ici.
 */

import {
  caseXY,
  CELL,
  centerXY,
  exitCell,
  LADDER,
  ladderXY,
  LAST_TRACK,
  boardIndex,
  QUARTER,
  stableCenterXY,
  stableXY,
  STABLE_SLOTS,
  TRACK,
  type Point,
} from '@lutom/engine';

import { CAMPS } from '../anim/tokens.js';
import { fbm, grille, hash, vnoise } from './bruit.js';
import { cheval } from './silhouette.js';

export interface Cartes {
  couleur: HTMLCanvasElement;
  relief: HTMLCanvasElement;
  brillance: HTMLCanvasElement;
}

export const PAPIER = '#E9DCB9';
export const ENCRE = '#2B2620';
/**
 * Écriture claire sur la toile d'une écurie (rouge, bleu, vert) : la crème
 * `#F4EAD0` ne faisait que 4,0:1 sur le vert. Tenu à 4,5:1 par
 * `anim/contraste.test.ts`.
 */
export const ETIQUETTE_ECURIE = '#FFFCF4';

/** Polices du carton : à attendre avant de peindre, sinon le canvas écrit en secours. */
export const POLICES_PLATEAU = ['40px Gloock', 'italic 20px "IM Fell French Canon"', '20px "Reenie Beanie"'];

/** Tourne un point du plateau autour du centre, d'un angle multiple de 90°. */
export function tourner(p: Point, degres: number): Point {
  const q = ((Math.round(degres / 90) % 4) + 4) % 4;
  let { x, y } = p;
  for (let k = 0; k < q; k += 1) [x, y] = [100 - y, x];
  return { x, y };
}

/** Peint les trois cartes, à `S` pixels de côté, plateau tourné de `rotation` degrés. */
export function peindrePlateau(S: number, rotation: number, slots = STABLE_SLOTS): Cartes {
  const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx === null) throw new Error('canvas 2D indisponible');
    return [c, ctx];
  };
  const [couleur, A] = mk();
  const [relief, H] = mk();
  const [brillance, G] = mk();

  const k = S / 100; // unités du moteur → pixels
  const c = CELL * k; // côté d'une case
  const at = (p: Point): Point => {
    const r = tourner(p, rotation);
    return { x: r.x * k, y: r.y * k };
  };
  const col = (q: number): string => CAMPS[q]?.color ?? '#888';
  const fonce = (q: number): string => CAMPS[q]?.shade ?? '#444';

  A.fillStyle = PAPIER;
  A.fillRect(0, 0, S, S);
  H.fillStyle = '#808080';
  H.fillRect(0, 0, S, S);
  G.fillStyle = '#121212';
  G.fillRect(0, 0, S, S);

  // Le noir est imprimé un rien décalé des aplats : le repérage d'une vieille litho.
  const decale = [1.6 * (S / 1024), 1.1 * (S / 1024)] as const;
  const encre = (fn: () => void) => {
    A.save();
    A.translate(decale[0], decale[1]);
    A.strokeStyle = ENCRE;
    A.fillStyle = ENCRE;
    fn();
    A.restore();
  };

  // --- Écuries : aplat de couleur, cheval en réserve, quatre places.
  for (let q = 0; q < 4; q += 1) {
    const centre = at(stableCenterXY(q));
    const w = 6 * c;
    const x = centre.x - w / 2;
    const y = centre.y - w / 2;
    A.fillStyle = col(q);
    A.fillRect(x + 4, y + 4, w - 8, w - 8);
    A.save();
    A.globalAlpha = 0.26;
    A.fillStyle = fonce(q);
    const mir = centre.x > S / 2;
    A.fill(cheval(x + (mir ? w * 0.1 : w * 0.02), y + w * 0.06, w * 0.0088, mir));
    A.restore();
    A.fillStyle = 'rgba(233,220,185,.92)';
    for (let slot = 0; slot < Math.min(slots, STABLE_SLOTS); slot += 1) {
      const p = at(stableXY(q, slot));
      A.beginPath();
      A.arc(p.x, p.y, c * 0.5, 0, Math.PI * 2);
      A.fill();
    }
    encre(() => {
      A.lineWidth = 2.2 * (S / 1024);
      A.strokeRect(x + 4, y + 4, w - 8, w - 8);
      for (let slot = 0; slot < Math.min(slots, STABLE_SLOTS); slot += 1) {
        const p = at(stableXY(q, slot));
        A.beginPath();
        A.arc(p.x, p.y, c * 0.5, 0, Math.PI * 2);
        A.stroke();
      }
      A.font = `italic ${String(c * 0.36)}px "IM Fell French Canon", serif`;
      A.textAlign = 'center';
      A.fillStyle = q === 3 ? ENCRE : ETIQUETTE_ECURIE;
      const nom = CAMPS[q]?.label.toLowerCase() ?? '';
      A.fillText(`Écurie des ${nom}s`, centre.x, y + w - c * 0.3);
    });
  }

  // --- Circuit, échelles, centre.
  const caseCarree = (p: Point, fill: string) => {
    A.fillStyle = fill;
    A.fillRect(p.x - c / 2 + 3, p.y - c / 2 + 3, c - 6, c - 6);
  };
  const sorties = new Map([0, 1, 2, 3].map((q) => [exitCell(q), q]));
  for (let i = 0; i < TRACK; i += 1) {
    const q = sorties.get(i);
    caseCarree(at(caseXY(i)), q === undefined ? '#F1E6C8' : col(q));
  }
  for (let q = 0; q < 4; q += 1) for (let s = 1; s <= LADDER; s += 1) caseCarree(at(ladderXY(q, s)), col(q));

  // Le centre : quatre triangles, chacun tourné vers l'échelle de sa couleur.
  const centre = at(centerXY());
  for (let q = 0; q < 4; q += 1) {
    const m = at(ladderXY(q, 1));
    const dx = Math.sign(Math.round(m.x - centre.x));
    const dy = Math.sign(Math.round(m.y - centre.y));
    const h = c / 2;
    A.fillStyle = col(q);
    A.beginPath();
    A.moveTo(centre.x, centre.y);
    if (dx === 0) {
      A.lineTo(centre.x - h, centre.y + dy * h);
      A.lineTo(centre.x + h, centre.y + dy * h);
    } else {
      A.lineTo(centre.x + dx * h, centre.y - h);
      A.lineTo(centre.x + dx * h, centre.y + h);
    }
    A.fill();
  }

  encre(() => {
    A.lineWidth = 2 * (S / 1024);
    const cadre = (p: Point) => A.strokeRect(p.x - c / 2 + 3, p.y - c / 2 + 3, c - 6, c - 6);
    for (let i = 0; i < TRACK; i += 1) cadre(at(caseXY(i)));
    for (let q = 0; q < 4; q += 1) for (let s = 1; s <= LADDER; s += 1) cadre(at(ladderXY(q, s)));
    A.strokeRect(centre.x - c / 2 + 1, centre.y - c / 2 + 1, c - 2, c - 2);
    A.beginPath();
    A.moveTo(centre.x - c / 2, centre.y - c / 2);
    A.lineTo(centre.x + c / 2, centre.y + c / 2);
    A.moveTo(centre.x + c / 2, centre.y - c / 2);
    A.lineTo(centre.x - c / 2, centre.y + c / 2);
    A.stroke();

    // Numéros des marches.
    A.font = `${String(c * 0.5)}px Gloock, serif`;
    A.textAlign = 'center';
    A.textBaseline = 'middle';
    for (let q = 0; q < 4; q += 1)
      for (let s = 1; s <= LADDER; s += 1) {
        const p = at(ladderXY(q, s));
        A.fillStyle = q === 3 ? ENCRE : ETIQUETTE_ECURIE;
        A.fillText(String(s), p.x, p.y + c * 0.04);
      }

    // Une flèche sur la case de sortie, un chevron à l'entrée de l'échelle.
    for (let q = 0; q < 4; q += 1) {
      const a = at(caseXY(exitCell(q)));
      const b = at(caseXY(boardIndex(q, 1)));
      A.save();
      A.translate(a.x, a.y);
      A.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      A.fillStyle = q === 3 ? ENCRE : ETIQUETTE_ECURIE;
      A.beginPath();
      A.moveTo(c * 0.26, 0);
      A.lineTo(-c * 0.14, -c * 0.2);
      A.lineTo(-c * 0.06, 0);
      A.lineTo(-c * 0.14, c * 0.2);
      A.fill();
      A.restore();
      const m = at(caseXY(boardIndex(q, LAST_TRACK)));
      const l1 = at(ladderXY(q, 1));
      A.save();
      A.translate(m.x, m.y);
      A.rotate(Math.atan2(l1.y - m.y, l1.x - m.x));
      A.strokeStyle = q === 3 ? fonce(q) : col(q);
      A.lineWidth = c * 0.09;
      A.lineCap = 'round';
      A.beginPath();
      A.moveTo(-c * 0.1, -c * 0.2);
      A.lineTo(c * 0.12, 0);
      A.lineTo(-c * 0.1, c * 0.2);
      A.stroke();
      A.restore();
    }

    // Un numéro tous les cinq pas, en petit, dans le coin des cases blanches.
    A.font = `italic ${String(c * 0.2)}px "IM Fell French Canon", serif`;
    A.fillStyle = 'rgba(43,38,32,.55)';
    for (let i = 0; i < TRACK; i += 1) {
      const pas = i % QUARTER;
      if (pas === 0 || pas % 5 !== 0) continue;
      const p = at(caseXY(i));
      A.fillText(String(pas), p.x + c * 0.26, p.y - c * 0.27);
    }
  });

  // Les comptes d'une partie d'autrefois, au crayon, dans la marge d'une écurie.
  A.save();
  A.fillStyle = 'rgba(70,64,60,.55)';
  A.font = `${String(c * 0.42)}px "Reenie Beanie", cursive`;
  A.translate(12.2 * c, 13.55 * c);
  A.rotate(-0.06);
  A.fillText('Jojo IIII  Mamie III', 0, 0);
  A.restore();

  passeAuPixel(A, H, G, S);
  return { couleur, relief, brillance };
}

/** Fibres, trame de demi-teinte, rousseurs, coins usés, pliure. */
function passeAuPixel(A: CanvasRenderingContext2D, H: CanvasRenderingContext2D, G: CanvasRenderingContext2D, S: number) {
  const a = A.getImageData(0, 0, S, S);
  const h = H.getImageData(0, 0, S, S);
  const g = G.getImageData(0, 0, S, S);
  const D = a.data;
  const HD = h.data;
  const GD = g.data;
  const u = S / 1024; // les tailles du bruit sont pensées pour 1024 px
  const sinA = Math.sin(0.26);
  const cosA = Math.cos(0.26);
  const gMid = grille((x, y) => fbm((x * 1024) / 70 + 3.1, (y * 1024) / 70 + 1.7, 3), 200);
  const gFox = grille((x, y) => fbm((x * 1024) / 26 + 9, (y * 1024) / 26 + 4, 2), 320);
  const trame = 4.2 * u;
  const bord = 9 * u;
  const coin = 70 * u;
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const o = (y * S + x) * 4;
      let r = D[o] ?? 0;
      let gg = D[o + 1] ?? 0;
      let b = D[o + 2] ?? 0;
      const X = x / u;
      const Y = y / u;
      const fib = hash(X * 0.7, Y * 1.3) * 0.5 + vnoise(X / 3, Y / 11) * 0.5;
      const mid = gMid(x / S, y / S);
      const colore = Math.max(r, gg, b) - Math.min(r, gg, b) > 45;
      let k = 0.94 + fib * 0.08 - (mid - 0.5) * 0.12;
      if (colore) {
        const tu = (x * cosA + y * sinA) / trame;
        const tv = (-x * sinA + y * cosA) / trame;
        const dd = Math.hypot(tu - Math.round(tu), tv - Math.round(tv));
        k *= 0.9 + (dd > 0.36 ? 0.14 : 0);
      }
      const fox = gFox(x / S, y / S);
      if (fox > 0.7) {
        const f = Math.min(1, (fox - 0.7) * 6);
        r = r * (1 - 0.18 * f) + 140 * 0.18 * f;
        gg = gg * (1 - 0.22 * f) + 100 * 0.22 * f;
        b = b * (1 - 0.3 * f) + 60 * 0.3 * f;
      }
      const ed = Math.min(x, y, S - 1 - x, S - 1 - y);
      const cd = Math.min(Math.hypot(x, y), Math.hypot(S - x, y), Math.hypot(x, S - y), Math.hypot(S - x, S - y));
      let usure = Math.max(0, 1 - ed / bord) * 0.7 + Math.max(0, 1 - cd / coin) * 0.9;
      usure = usure * (0.6 + mid * 0.8) - 0.25;
      // Le plateau se plie en deux : une pliure au milieu.
      const pli = Math.max(0, 1 - Math.abs(x - S / 2) / (4 * u));
      usure = Math.max(usure, pli * 0.45 * (0.5 + vnoise(X, Y / 6)));
      if (usure > 0) {
        const w = Math.min(1, usure * 1.6);
        r = r * (1 - w) + 188 * w;
        gg = gg * (1 - w) + 180 * w;
        b = b * (1 - w) + 165 * w;
      }
      D[o] = r * k;
      D[o + 1] = gg * k;
      D[o + 2] = b * k;
      const hv = 128 + (fib - 0.5) * 34 + (mid - 0.5) * 30 - Math.max(0, usure) * 40 - pli * 60;
      HD[o] = HD[o + 1] = HD[o + 2] = Math.max(0, Math.min(255, hv));
      const gv = usure > 0.2 ? 8 : colore ? 70 : 26;
      GD[o] = GD[o + 1] = GD[o + 2] = gv;
    }
  }
  A.putImageData(a, 0, 0);
  H.putImageData(h, 0, 0);
  G.putImageData(g, 0, 0);
}
