#!/usr/bin/env node
/**
 * Vérifie que l'accueil ne construit aucun canevas WebGL.
 *
 * `DiceStage` doit rester démonté tant qu'aucune table n'est rejointe : le
 * rapport a mesuré 540 Kio de moteur 3D et un contexte WebGL ouverts sur
 * l'écran de saisie du pseudo (docs/refonte/audits/lutom.md, P1, axe A).
 *
 *   node packages/client/scripts/verifier-accueil.mjs http://localhost:5174
 */
import { chromium } from 'playwright';

const url = process.argv[2];
if (!url) {
  console.error('usage : node verifier-accueil.mjs <url>');
  process.exit(2);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'networkidle' });
const canvases = await page.locator('canvas').count();
await browser.close();

if (canvases > 0) {
  console.error(`ÉCHEC : ${String(canvases)} canevas sur l'accueil (attendu 0)`);
  process.exit(1);
}
console.log('OK : aucun canevas sur l’accueil');
