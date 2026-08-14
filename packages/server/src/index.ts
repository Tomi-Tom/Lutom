/** Démarrage autonome : un port, un process, le client statique servi avec. */

import { createLutomServer, SOCKET_PATH } from './app.js';

const PORT = Number(process.env.PORT ?? 3002);

createLutomServer().listen(PORT, () => {
  console.log(`Lutom écoute sur http://localhost:${String(PORT)} (canal ${SOCKET_PATH})`);
});
