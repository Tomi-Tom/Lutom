/**
 * `docs/RULES.md` se déclare normatif : son tableau des variantes (§11) doit
 * dire les mêmes défauts que le moteur. Il a dit « OFF » pour
 * `victoireUnCheval` pendant deux mois, alors que le moteur jouait « ON »
 * (audit des règles, constat 3). Ce test lit le tableau ligne par ligne.
 *
 * Il vit ici plutôt que dans le moteur : le moteur ne connaît pas le système
 * de fichiers, le serveur si.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DEFAULT_OPTIONS, OPTION_IDS } from '@lutom/engine';

const racine = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const regles = readFileSync(join(racine, 'docs/RULES.md'), 'utf8');

/** Défauts lus dans le tableau de la §11 : `| \`id\` | libellé | ON/OFF | règles |`. */
function defautsDuTableau(): Record<string, boolean> {
  const section = regles.slice(regles.indexOf('## 11. Variantes'));
  const lignes = section.split('\n').filter((ligne) => /^\| `[a-zA-Z0-9]+` \|/.test(ligne));
  const lus: Record<string, boolean> = {};
  for (const ligne of lignes) {
    const cellules = ligne.split('|').map((cellule) => cellule.trim());
    const id = (cellules[1] ?? '').replace(/`/g, '');
    const defaut = cellules[3];
    if (defaut !== 'ON' && defaut !== 'OFF') continue;
    lus[id] = defaut === 'ON';
  }
  return lus;
}

describe('RULES.md ↔ moteur', () => {
  it('le tableau des variantes donne les défauts de DEFAULT_OPTIONS', () => {
    const lus = defautsDuTableau();
    expect(Object.keys(lus).sort()).toEqual([...OPTION_IDS].sort());
    for (const id of OPTION_IDS) expect({ id, defaut: lus[id] }).toEqual({ id, defaut: DEFAULT_OPTIONS[id] });
  });

  it('chaque titre de variante annonce le même défaut', () => {
    for (const id of OPTION_IDS) {
      const titre = regles.split('\n').find((ligne) => ligne.startsWith('### 11.') && ligne.includes(`\`${id}\``));
      expect(titre, id).toBeDefined();
      expect(titre).toContain(DEFAULT_OPTIONS[id] ? '(ON par défaut)' : '(OFF par défaut)');
    }
  });
});
