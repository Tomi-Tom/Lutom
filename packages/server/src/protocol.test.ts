/**
 * Le chemin du canal est la seule chaîne que trois fichiers doivent connaître :
 * le montage Socket.IO, le déploiement (`vercel.json`) et le point d'entrée en
 * fonctions (`api/socket.ts`). Une divergence ne casse aucun build et ne se
 * voit qu'en production, sous la forme d'un client qui ne se connecte jamais :
 * ce test transforme une panne silencieuse en échec de CI.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SOCKET_PATH_FUNCTIONS, SOCKET_PATH_STANDALONE, socketPathFor } from '@lutom/engine';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const readRepoFile = (relative: string): string => readFileSync(join(repoRoot, relative), 'utf8');

interface VercelConfig {
  buildCommand?: string;
  functions?: Record<string, unknown>;
}

describe('chemin du canal Socket.IO', () => {
  const vercel = JSON.parse(readRepoFile('vercel.json')) as VercelConfig;

  it('choisit le chemin selon l’hébergement', () => {
    expect(socketPathFor({})).toBe(SOCKET_PATH_STANDALONE);
    expect(socketPathFor({ VERCEL: '1' })).toBe(SOCKET_PATH_FUNCTIONS);
  });

  it('correspond à l’emplacement de la fonction déclarée dans vercel.json', () => {
    const entries = Object.keys(vercel.functions ?? {});
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    // Sur une plateforme de fonctions, la route est l'emplacement du fichier :
    // `api/socket.ts` répond sous `/api/socket`, et le canal doit vivre là.
    const route = `/${entry.replace(/\.[^./]+$/, '')}`;
    expect(route).toBe(SOCKET_PATH_FUNCTIONS);
    expect(existsSync(join(repoRoot, entry))).toBe(true);
  });

  it('correspond au chemin injecté dans le build du client', () => {
    const build = vercel.buildCommand ?? '';
    const match = /VITE_SOCKET_PATH=(\S+)/.exec(build);
    expect(match?.[1]).toBe(SOCKET_PATH_FUNCTIONS);
  });

  it('correspond au proxy de développement du client', () => {
    // En développement, Vite relaie le canal vers le serveur local : la clé du
    // proxy doit être exactement le chemin par défaut.
    const config = readRepoFile('packages/client/vite.config.ts');
    expect(config).toContain(`'${SOCKET_PATH_STANDALONE}'`);
  });

  it('est bien monté par le point d’entrée en fonctions', () => {
    const entry = readRepoFile('api/socket.ts');
    // Le fichier ne doit rien recopier : il réexporte le serveur assemblé, qui
    // lit le chemin depuis la constante.
    expect(entry).toContain('createLutomServer');
    expect(entry).not.toMatch(/path\s*:\s*['"]/);
  });
});
