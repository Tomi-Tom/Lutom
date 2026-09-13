#!/usr/bin/env node
/**
 * Combien de l'écran le plateau occupe-t-il, sur un bureau ?
 *
 * Le rapport mesurait 407 px de côté sur 1280 × 800, soit 16 % de la surface
 * et 51 % de la hauteur : « le jeu est plus lisible sur téléphone que sur
 * ordinateur ». La cible du plan est 60 à 70 % de la **hauteur** — la surface
 * ne peut pas y arriver, un carré de 60 % de 1 024 000 px² demanderait 784 px
 * de côté sur un écran qui n'en a que 800 de haut, barre d'onglets comprise.
 *
 * Le script sème une partie (pseudo, table, trois robots, lancement) parce que
 * le plateau n'existe pas avant, puis mesure le SVG.
 *
 *   node packages/client/scripts/mesurer-plateau.mjs http://localhost:5174
 */
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5174';
const LARGEUR = 1280;
const HAUTEUR = 800;
const CIBLE_HAUTEUR = 60; // pour cent

const navigateur = await chromium.launch();
const page = await navigateur.newPage({ viewport: { width: LARGEUR, height: HAUTEUR } });
await page.goto(url);
await page.getByPlaceholder('Jean-Mi').fill('Mesureur');
await page.getByRole('button', { name: /courir seul/i }).click();
await page.waitForSelector('.lutom-plateau svg', { timeout: 15_000 });
await page.waitForTimeout(600);

const boite = await page.locator('.lutom-plateau svg').first().boundingBox();
await navigateur.close();

if (boite === null) {
  console.error('ÉCHEC : plateau introuvable');
  process.exit(1);
}

const cote = Math.min(boite.width, boite.height);
const partHauteur = (cote / HAUTEUR) * 100;
const partSurface = ((cote * cote) / (LARGEUR * HAUTEUR)) * 100;

console.log(
  `Plateau ${cote.toFixed(0)} px de côté sur ${String(LARGEUR)}×${String(HAUTEUR)} — ` +
    `${partHauteur.toFixed(1)} % de la hauteur, ${partSurface.toFixed(1)} % de la surface`,
);

if (partHauteur < CIBLE_HAUTEUR) {
  console.error(`ÉCHEC : ${partHauteur.toFixed(1)} % de la hauteur, cible ${String(CIBLE_HAUTEUR)} %`);
  process.exit(1);
}
console.log('OK');
