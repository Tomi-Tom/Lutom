/**
 * Setup Vitest : matchers `@testing-library/jest-dom` (`toBeInTheDocument`,
 * etc.), chargés avant chaque fichier de test qui en a besoin.
 */
import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * `@testing-library/react` ne démonte automatiquement un rendu entre deux
 * tests que si `afterEach` existe sur l'objet global — ce que fait
 * `globals: true` de Vitest, réglage qu'on n'active pas ici (chaque fichier
 * importe explicitement `describe`/`it`/`expect`). Sans ce nettoyage, un
 * `render()` du test suivant s'ajoute au DOM du précédent au lieu de le
 * remplacer, et les deux restent abonnés au store Zustand partagé.
 */
afterEach(() => {
  cleanup();
});

/**
 * jsdom n'implémente pas `ResizeObserver` (utilisé par `useSquareArea`,
 * `packages/client/src/lib/layout.ts`, pour mesurer le plateau). Un bouchon
 * minimal suffit : aucun test de rendu n'a besoin qu'il déclenche réellement.
 */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
