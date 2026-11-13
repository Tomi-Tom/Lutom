/**
 * Bruits de valeur pour peindre le carton, le plancher et la poussière.
 *
 * Tout est déterministe : deux peintures du même plateau donnent le même
 * plateau, au pixel près. C'est ce qui permet de le repeindre sans qu'il
 * « bouge » quand on change de palier.
 */

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}

export function fbm(x: number, y: number, octaves = 4): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i += 1) {
    s += a * vnoise(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}

/**
 * Bruit précalculé sur une grille, relu en bilinéaire : la peinture au pixel
 * reste rapide même pour un fbm à plusieurs octaves.
 */
export function grille(fn: (x: number, y: number) => number, n = 256): (x: number, y: number) => number {
  const a = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j += 1) for (let i = 0; i <= n; i += 1) a[j * (n + 1) + i] = fn(i / n, j / n);
  return (x, y) => {
    const fx = clamp(x, 0, 1) * n;
    const fy = clamp(y, 0, 1) * n;
    const i = Math.min(n - 1, fx | 0);
    const j = Math.min(n - 1, fy | 0);
    const u = fx - i;
    const v = fy - j;
    const o = j * (n + 1) + i;
    return lerp(lerp(a[o] ?? 0, a[o + 1] ?? 0, u), lerp(a[o + n + 1] ?? 0, a[o + n + 2] ?? 0, u), v);
  };
}
