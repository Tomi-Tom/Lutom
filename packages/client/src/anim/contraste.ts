/**
 * Le rapport de contraste WCAG, de 1 à 21.
 *
 * Il ne sert pas au rendu : il sert aux tests. Une palette se vérifie une
 * fois, à froid, plutôt qu'à l'œil sur une capture — c'est exactement le
 * défaut que Tartopom a payé en posant le même laiton sur deux fonds, 6,3:1
 * d'un côté et 2,1:1 de l'autre, sans que rien ne le dise.
 */

/** `#rrggbb` → les trois canaux. Une entrée illisible vaut noir : un test faux vaut mieux qu'un test qui jette. */
function versRvb(couleur: string): [number, number, number] {
  const trouve = /^#?([0-9a-f]{6})$/i.exec(couleur.trim());
  if (trouve === null) return [0, 0, 0];
  const n = Number.parseInt(trouve[1] ?? '000000', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminance relative, telle que WCAG 2.1 la définit. */
function luminance(couleur: string): number {
  const canal = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, v, b] = versRvb(couleur);
  return 0.2126 * canal(r) + 0.7152 * canal(v) + 0.0722 * canal(b);
}

export function contraste(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `fg` posée à l'opacité `alpha` sur `bg` : la couleur réellement vue, en `#rrggbb`. */
export function melange(fg: string, bg: string, alpha: number): string {
  const a = versRvb(fg);
  const b = versRvb(bg);
  return `#${[0, 1, 2]
    .map((i) => Math.round((a[i] ?? 0) * alpha + (b[i] ?? 0) * (1 - alpha)).toString(16).padStart(2, '0'))
    .join('')}`;
}
