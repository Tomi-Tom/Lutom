/**
 * Où joindre le salon.
 *
 * - **en production**, le Worker Cloudflare : `VITE_CHANNEL_URL`, posée au
 *   build par `vercel.json` ;
 * - **en développement**, l'origine de la page : Vite relaie `/ws` jusqu'au
 *   salon local (`npm run dev`, port 3002).
 *
 * Décidé au build, jamais à l'exécution : c'est une propriété du déploiement,
 * et une fonction pure se teste sans monter le moindre socket.
 */

import { CHANNEL_PATH } from '@lutom/engine';

/** L'hôte du salon : l'adresse posée au build si elle est utilisable, sinon la page. */
export function channelBase(env: { VITE_CHANNEL_URL?: unknown }, pageOrigin: string): string {
  const raw = env.VITE_CHANNEL_URL;
  const clean = typeof raw === 'string' ? raw.trim() : '';
  return clean.length > 0 ? clean : pageOrigin;
}

/**
 * L'adresse absolue du canal.
 *
 * Le navigateur exige un schéma WebSocket : `https` devient `wss`, `http`
 * devient `ws`. Le chemin est **écrasé** par celui du canal plutôt qu'ajouté :
 * une adresse configurée avec un chemin parasite ne doit pas survivre jusqu'au
 * WebSocket, c'est exactement la même trahison par une autre porte.
 *
 * `pageSecurisee` n'est pas une précaution de plus, c'est **la** règle qui
 * décide. Une page servie en `https` ne peut pas ouvrir un canal en clair : le
 * navigateur refuse la construction du `WebSocket`, l'exception remonte au
 * montage, et l'application ne s'affiche pas du tout — écran noir, aucun
 * message. C'est ce qui s'est produit en production, parce que
 * `VITE_CHANNEL_URL` avait été posée en `http://` sur un hôte qui sert
 * pourtant en `https`. Une variable d'environnement mal écrite ne doit pas
 * pouvoir éteindre le jeu : quand la page est sûre, le canal l'est aussi, et
 * l'adresse configurée n'a pas voix au chapitre.
 */
export function channelUrl(
  base: string,
  path: string = CHANNEL_PATH,
  pageSecurisee = false,
): string {
  const url = new URL(base);
  url.protocol = pageSecurisee || url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = path;
  url.search = '';
  url.hash = '';
  return url.toString();
}
