// Généré par scripts/pions/generer.mjs : ne pas modifier à la main.
// Un sprite par camp (quadrant 0..3), puis le bouton de Mamie.
export interface SpriteMeta { src: string; w: number; h: number; anchor: number; ppu: number }
export const CHEVAUX: readonly SpriteMeta[] = [
  {
    "src": "/pions/cheval-rouge.png",
    "w": 168,
    "h": 213,
    "anchor": 175.5,
    "ppu": 150
  },
  {
    "src": "/pions/cheval-bleu.png",
    "w": 168,
    "h": 213,
    "anchor": 175.5,
    "ppu": 150
  },
  {
    "src": "/pions/cheval-vert.png",
    "w": 168,
    "h": 213,
    "anchor": 175.5,
    "ppu": 150
  },
  {
    "src": "/pions/cheval-jaune.png",
    "w": 168,
    "h": 213,
    "anchor": 175.5,
    "ppu": 150
  }
];
export const BOUTON: SpriteMeta = {
  "src": "/pions/bouton.png",
  "w": 168,
  "h": 213,
  "anchor": 179.25,
  "ppu": 150
};
