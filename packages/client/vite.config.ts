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
      // Le salon local (`npm run dev`, port 3002) : le client vise l'origine
      // de la page en développement, Vite fait le reste.
      '/ws': {
        target: 'ws://localhost:3002',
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
    },
  }),
});
