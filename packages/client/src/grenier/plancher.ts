/**
 * Le plancher du grenier, dans le rayon de la lucarne, peint une fois.
 *
 * Les lames suivent la perspective du plateau (il est posé dessus), le rayon
 * y tombe au même endroit que sur le carton (`scene.ts`), et le plateau y
 * jette son ombre, vers le bas et la droite. Le tout est peint en basse
 * résolution puis agrandi : un plancher dans la pénombre n'a pas besoin de
 * plus, et la peinture reste sous les 60 ms.
 */

import { hash, vnoise } from './bruit.js';
import { PLATEAU, rayon } from './scene.js';

/** Zone peinte, en pixels de scène : la scène 16:9 et une marge pour les écrans plus hauts ou plus larges. */
export const ZONE_PLANCHER = { x: -320, y: -240, w: 2560, h: 1560 } as const;

/** Peint le plancher sur `canvas` ; `echelle` est la résolution par pixel de scène. */
export function peindrePlancher(canvas: HTMLCanvasElement, echelle: number): void {
  const W = Math.round(ZONE_PLANCHER.w * echelle);
  const H = Math.round(ZONE_PLANCHER.h * echelle);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const img = ctx.createImageData(W, H);
  const D = img.data;
  const B = PLATEAU.cote;
  const P = PLATEAU.perspective;
  const cosT = Math.cos((PLATEAU.inclinaison * Math.PI) / 180);
  const sinT = Math.sin((PLATEAU.inclinaison * Math.PI) / 180);
  const lame = (1.55 * B) / 15;
  for (let py = 0; py < H; py += 1) {
    const Y = ZONE_PLANCHER.y + py / echelle - PLATEAU.cy;
    // Retour du point d'écran vers le plan du plancher (celui du plateau).
    const v = (Y * P) / (cosT * P + Y * sinT);
    const s = P / (P - v * sinT);
    for (let px = 0; px < W; px += 1) {
      const X = ZONE_PLANCHER.x + px / echelle - PLATEAU.cx;
      const u = X / s;
      const o = (py * W + px) * 4;
      const fi = (u + 4000) / lame;
      const pi = Math.floor(fi);
      const fu = fi - pi;
      const ton = 0.8 + hash(pi, 3) * 0.32;
      const ondule = vnoise(pi * 7.3, v / 260) * 3 + vnoise(pi * 3.1 + 9, v / 70) * 0.6;
      const veine = 0.84 + 0.16 * Math.sin((fu * 9 + ondule) * Math.PI * 2) * (0.6 + 0.4 * vnoise(fu * 12, v / 30 + pi));
      let k = ton * veine;
      k *= 0.3 + 0.7 * Math.min(1, Math.min(fu, 1 - fu) / 0.028); // joints
      const decal = hash(pi, 1) * 900;
      const fv = ((((v + decal + 4000) / 900) % 1) + 1) % 1;
      if (fv < 0.005) k *= 0.35; // aboutements
      if ((fv < 0.028 || fv > 0.985) && Math.abs(fu - 0.5) > 0.28 && Math.abs(fu - 0.5) < 0.34) k *= 0.4; // clous
      const bx = u / B + 0.5;
      const by = 0.5 - v / B;
      // Ombre du plateau sur le plancher (lumière venue de la gauche, en haut).
      const dans = (dx: number, dy: number) => bx > dx && bx < 1 + dx && by > -dy && by < 1 - dy;
      let ombre = 1;
      if (dans(0.022, 0.012)) ombre = 0.55;
      else if (dans(0.04, 0.02)) ombre = 0.78;
      const b = rayon(bx, by) * ombre;
      const poussiere = 0.97 + 0.06 * vnoise(px / 3, py / 3);
      const r = 128 * k;
      const g = 116 * k;
      const bl = 100 * k;
      D[o] = Math.min(255, r * (0.42 + b * 0.95) * poussiere + 6);
      D[o + 1] = Math.min(255, g * (0.44 + b * 0.85) * poussiere + 7);
      D[o + 2] = Math.min(255, bl * (0.5 + b * 0.62) * poussiere + 9);
      D[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Le grenier se perd dans l'ombre vers les bords.
  const cx = (PLATEAU.cx - 60 - ZONE_PLANCHER.x) * echelle;
  const cy = (PLATEAU.cy - ZONE_PLANCHER.y) * echelle;
  const gr = ctx.createRadialGradient(cx, cy, 300 * echelle, cx, cy, 1250 * echelle);
  gr.addColorStop(0, 'rgba(10,12,18,0)');
  gr.addColorStop(1, 'rgba(10,12,18,.66)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, W, H);
}
