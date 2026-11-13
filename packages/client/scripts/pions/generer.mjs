// Tourne les pions une fois pour toutes : `node scripts/pions/generer.mjs`
// depuis `packages/client`. Écrit `public/pions/*.png` et `src/grenier/sprites.gen.ts`.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ici = dirname(fileURLToPath(import.meta.url));
const racine = join(ici, '..', '..');
const PPU = 150;

const nav = await chromium.launch();
const page = await nav.newPage();
await page.setContent('<!doctype html><body></body>');
await page.addScriptTag({ content: readFileSync(join(ici, 'tour.js'), 'utf8') });
const t0 = Date.now();
const res = await page.evaluate((ppu) => window.rendrePions(ppu), PPU);
console.log('rendu en', Date.now() - t0, 'ms');
await nav.close();

const ecrire = (nom, sprite) => {
  writeFileSync(join(racine, 'public', 'pions', `${nom}.png`), Buffer.from(sprite.url.split(',')[1], 'base64'));
  return { src: `/pions/${nom}.png`, w: sprite.w, h: sprite.h, anchor: Math.round(sprite.anchor * 100) / 100, ppu: sprite.ppu };
};
const noms = ['rouge', 'bleu', 'vert', 'jaune'];
const chevaux = res.horses.map((s, q) => ecrire(`cheval-${noms[q]}`, s));
const bouton = ecrire('bouton', res.button);
const ts = `// Généré par scripts/pions/generer.mjs : ne pas modifier à la main.
// Un sprite par camp (quadrant 0..3), puis le bouton de Mamie.
export interface SpriteMeta { src: string; w: number; h: number; anchor: number; ppu: number }
export const CHEVAUX: readonly SpriteMeta[] = ${JSON.stringify(chevaux, null, 2)};
export const BOUTON: SpriteMeta = ${JSON.stringify(bouton, null, 2)};
`;
writeFileSync(join(racine, 'src', 'grenier', 'sprites.gen.ts'), ts);
console.log('écrit', chevaux.length + 1, 'sprites');
