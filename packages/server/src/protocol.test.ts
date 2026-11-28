/**
 * Le canal doit être trouvé au même endroit par trois fichiers : le build de
 * production (`vercel.json`, qui pose l'adresse du Worker), le proxy de
 * développement (`vite.config.ts`) et le salon local (`index.ts`). Une
 * divergence ne casse aucun build et ne se voit qu'à l'usage, sous la forme
 * d'un client qui ne se connecte jamais : ce test transforme une panne
 * silencieuse en échec.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { CHANNEL_PATH } from '@lutom/engine';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const readRepoFile = (relative: string): string => readFileSync(join(repoRoot, relative), 'utf8');

interface VercelConfig {
  buildCommand?: string;
  functions?: Record<string, unknown>;
}

describe('chemin du canal', () => {
  it('le build de production vise le Worker, en wss et sans chemin à lui', () => {
    const vercel = JSON.parse(readRepoFile('vercel.json')) as VercelConfig;
    const match = /VITE_CHANNEL_URL=(\S+)/.exec(vercel.buildCommand ?? '');
    expect(match?.[1]).toMatch(/^wss:\/\/[^/]+\.workers\.dev$/);
    // Plus aucune fonction : le temps réel ne vit plus sur Vercel.
    expect(vercel.functions).toBeUndefined();
  });

  it('le proxy de développement relaie le chemin du canal jusqu’au salon local', () => {
    const config = readRepoFile('packages/client/vite.config.ts');
    const port = /PORT \?\? (\d+)/.exec(readRepoFile('packages/server/src/index.ts'))?.[1];
    expect(config).toContain(`'${CHANNEL_PATH}': {`);
    expect(config).toContain(`target: 'ws://localhost:${String(port)}'`);
  });
});
