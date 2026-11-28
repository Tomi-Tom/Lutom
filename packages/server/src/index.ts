/** Le salon local, pour le développement : `PORT` (3002 par défaut). */

import { CHANNEL_PATH } from '@lutom/engine';

import { createLutomServer } from './app.js';

const PORT = Number(process.env.PORT ?? 3002);

createLutomServer().listen(PORT, () => {
  console.log(`Le salon de Lutom écoute sur ws://localhost:${String(PORT)}${CHANNEL_PATH}`);
});
