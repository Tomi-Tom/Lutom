import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.js';
import { armerPremierGeste } from './audio/bruitages.js';
// Le cadre commun d'abord, la feuille du jeu ensuite : les quatre variables
// `--arcade-*` posées dans `styles.css` habillent ses composants.
import '@tombp/arcade/arcade.css';
import './styles.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Point de montage introuvable : #root');
}

// Le premier appui, n'importe lequel, ouvre l'unique contexte audio (celui de
// l'arcade) et lance le chargement des sons. L'accueil n'en coûte aucun octet.
armerPremierGeste();

createRoot(container).render(
  <StrictMode>
    {/* `reducedMotion="user"` neutralise les animations de transformation pour
        qui a demandé moins de mouvement au niveau du système. La file, elle,
        raccourcit les temps de pose : les deux réglages se complètent. */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
