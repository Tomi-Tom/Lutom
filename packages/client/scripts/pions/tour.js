/*
 * Le tour à bois : chaque pion est un profil tourné, rendu une fois par lancer
 * de rayons sur un champ de distance (lumière de la lucarne, laque écaillée,
 * hêtre). Repris de la maquette « Le Grenier » (`_suivi/maquettes`).
 *
 * Exécuté dans un navigateur par `generer.mjs` : les images sortent en PNG dans
 * `public/pions/`. Rien de ceci n'est chargé par le jeu.
 */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lin = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((c) => c ** 2.2);
};
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
function fbm(x, y, o = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}

const KEY = [1.22, 1.08, 0.86];
const AMB = [0.36, 0.37, 0.41];

function lathe({ prof, H = 1, elev = 30, light, mat, w, h, ppu, ss = 2 }) {
  const N = 256, tab = new Float32Array(N + 1);
  let maxR = 0;
  for (let k = 0; k <= N; k++) {
    tab[k] = prof((k / N) * H);
    maxR = Math.max(maxR, tab[k]);
  }
  const R = (y) => {
    if (y <= 0) return tab[0];
    if (y >= H) return tab[N];
    const f = (y / H) * N, i = f | 0;
    return lerp(tab[i], tab[i + 1], f - i);
  };
  const e = (elev * Math.PI) / 180, se = Math.sin(e), ce = Math.cos(e);
  const F = [0, -se, -ce], U = [0, ce, -se];
  const Ln = norm(light), V = [-F[0], -F[1], -F[2]], Hh = norm([Ln[0] + V[0], Ln[1] + V[1], Ln[2] + V[2]]);
  const sdf = (x, y, z) => Math.max((Math.hypot(x, z) - R(y)) * 0.55, -y, y - H);
  // Le pied du pion (centre de sa base) tombe sur la ligne `anchor` de l'image.
  const anchor = h - (maxR * se * ppu + 3);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext('2d'), img = cx.createImageData(w, h), D = img.data;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      let rr = 0, gg = 0, bb = 0, aa = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const a = (px + (sx + 0.5) / ss - w / 2) / ppu, b = (anchor - (py + (sy + 0.5) / ss)) / ppu;
          const ox = a, oy = b * U[1] - 4 * F[1], oz = b * U[2] - 4 * F[2];
          let t = 0, hit = false;
          for (let i = 0; i < 140; i++) {
            const d = sdf(ox + F[0] * t, oy + F[1] * t, oz + F[2] * t);
            if (d < 0.0012) {
              hit = true;
              break;
            }
            t += Math.max(d, 0.0015);
            if (t > 9) break;
          }
          if (!hit) continue;
          const x = ox + F[0] * t, y = oy + F[1] * t, z = oz + F[2] * t, ep = 0.004;
          const n = norm([
            sdf(x + ep, y, z) - sdf(x - ep, y, z),
            sdf(x, y + ep, z) - sdf(x, y - ep, z),
            sdf(x, y, z + ep) - sdf(x, y, z - ep),
          ]);
          const m = mat({ x, y, z, n, H });
          const dif = Math.max(0, dot(n, Ln) * 0.75 + 0.25);
          const sky = 0.5 + 0.5 * n[1];
          const ao = clamp(0.55 + y * 2.2, 0.55, 1);
          const sp = Math.pow(Math.max(0, dot(n, Hh)), m.shin || 30) * (m.spec || 0);
          for (let c = 0; c < 3; c++) {
            const v = m.c[c] * (AMB[c] * sky * ao + KEY[c] * dif * ao) + sp * KEY[c];
            if (c === 0) rr += v;
            else if (c === 1) gg += v;
            else bb += v;
          }
          aa++;
        }
      if (!aa) continue;
      const o4 = (py * w + px) * 4, k = 1 / aa;
      D[o4] = clamp(rr * k, 0, 1) ** (1 / 2.2) * 255;
      D[o4 + 1] = clamp(gg * k, 0, 1) ** (1 / 2.2) * 255;
      D[o4 + 2] = clamp(bb * k, 0, 1) ** (1 / 2.2) * 255;
      D[o4 + 3] = (aa / (ss * ss)) * 255;
    }
  cx.putImageData(img, 0, 0);
  return { url: cv.toDataURL('image/png'), anchor, w, h, ppu };
}

const COL = ['#B8432F', '#2F5E92', '#3E8048', '#D9A82E'];
const BEECH = [0.62, 0.42, 0.22];
const LIGHT = [-0.71, 0.64, -0.27];
/**
 * Second repère pour les daltoniens : des filets de hêtre nu tournés dans la
 * laque, un par camp de plus que le précédent. Rouge uni, bleu un filet, vert
 * deux, jaune trois — le compte se lit sans la couleur.
 */
const BANDS = [[], [[0.262, 0.312]], [[0.2, 0.238], [0.31, 0.348]], [[0.18, 0.21], [0.258, 0.288], [0.336, 0.366]]];

function horse(q, size) {
  const camp = lin(COL[q]);
  const prof = (y) => {
    if (y < 0.065) return 0.44 + Math.min(1, y / 0.02) * 0.02 - Math.max(0, y - 0.045) * 1.5;
    if (y < 0.12) return 0.4 - (y - 0.065) * 1.2;
    if (y < 0.44) {
      const k = (y - 0.12) / 0.32;
      return 0.33 - 0.13 * Math.sin((k * Math.PI) / 2);
    }
    if (y < 0.5) return 0.2 + 0.08 * Math.sin(((y - 0.44) / 0.06) * Math.PI);
    if (y < 0.6) return 0.19 - (y - 0.5) * 0.6;
    const ball = Math.sqrt(Math.max(0, 0.042 - (y - 0.795) ** 2));
    return Math.max(0.13 - (y - 0.6) * 0.5, ball);
  };
  return lathe({
    prof, H: 1.0, elev: 30, light: LIGHT, ...size,
    mat: ({ x, y, z, n }) => {
      const grain = 0.86 + 0.14 * Math.sin(y * 70 + fbm(x * 4 + 3, z * 4, 2) * 9);
      const wood = BEECH.map((v) => v * grain);
      if (y > 0.44 && y < 0.5) return { c: wood.map((v) => v * 0.9), spec: 0.35, shin: 40 };
      const band = BANDS[q].find(([a, b]) => y > a - 0.007 && y < b + 0.007);
      if (band) {
        // Le filet est tourné : deux gorges sombres le bordent, il se lit même sur le jaune.
        const groove = y < band[0] || y > band[1];
        return groove ? { c: wood.map((v) => v * 0.18), spec: 0.1, shin: 20 } : { c: wood.map((v) => v * 1.15), spec: 0.4, shin: 50 };
      }
      const chip = fbm(x * 7 + y * 9 + q * 3, z * 7 - y * 5, 3);
      const edge = (y < 0.07 ? 0.2 : 0) + (y > 0.93 ? 0.14 : 0) + (Math.abs(n[1]) > 0.85 && y < 0.1 ? 0.08 : 0);
      if (chip > 0.73 - edge) return { c: wood, spec: 0.06, shin: 10 };
      return { c: camp.map((v) => v * (0.92 + 0.08 * vnoise(x * 20, y * 20))), spec: 0.5, shin: 70 };
    },
  });
}

/** Le bouton du manteau de Mamie, qui remplace le cheval jaune perdu. */
function button(size) {
  const camp = lin(COL[3]);
  const prof = (y) => (y < 0.17 ? 0.34 + 0.07 * Math.sin(Math.min(1, y / 0.17) * Math.PI) : 0);
  return lathe({
    prof, H: 0.17, elev: 30, light: LIGHT, ...size,
    mat: ({ x, z, n }) => {
      const top = n[1] > 0.7, rim = Math.hypot(x, z);
      const hole = [[0.07, 0.07], [-0.07, 0.07], [0.07, -0.07], [-0.07, -0.07]].some(([a, b]) => Math.hypot(x - a, z - b) < 0.032);
      if (top && hole) return { c: [0.05, 0.03, 0.01], spec: 0 };
      const tone = top && rim < 0.26 ? 0.82 : 1;
      return { c: camp.map((v) => v * tone * (0.9 + 0.1 * vnoise(x * 30, z * 30))), spec: 0.7, shin: 90 };
    },
  });
}

window.rendrePions = (ppu) => {
  const size = { w: Math.round(1.12 * ppu), h: Math.round(1.42 * ppu), ppu, ss: 2 };
  return { horses: [0, 1, 2, 3].map((q) => horse(q, size)), button: button(size) };
};
