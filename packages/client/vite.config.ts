import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { configVitestRendu } from '@tombp/arcade/test';
import { defineConfig } from 'vite';

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@lutom/engine': resolve('../engine/src/index.ts'),
      '@': resolve('./src'),
    },
  },
  server: {
    // Écoute sur toutes les interfaces : en développement, on veut pouvoir
    // ouvrir la table depuis un téléphone du même réseau.
    host: true,
    port: 5174,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3002',
        ws: true,
      },
    },
  },
  // Le socle de test de rendu de la collection : jsdom, `globals`, et les
  // doublures communes (`matchMedia`, `AudioContext`, nettoyage entre deux
  // tests). Notre propre setup vient après le sien.
  ...configVitestRendu({
    test: {
      setupFiles: ['./src/setupTests.ts'],
      server: {
        // `@tombp/arcade` 0.1.0 publie un `dist/` dont les imports relatifs
        // n'ont pas d'extension (`./fiches`) : valide pour un bundler, refusé
        // par la résolution ESM de Node, qui est celle que Vitest emploie pour
        // les dépendances externalisées. Les transformer par Vite contourne le
        // défaut sans toucher au paquet, qui est en lecture seule ici ; à
        // retirer quand une version publiée corrigera ses extensions.
        deps: { inline: ['@tombp/arcade'] },
      },
    },
  }),
});
