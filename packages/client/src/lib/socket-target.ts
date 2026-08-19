/**
 * Où joindre le canal temps réel.
 *
 * Trois hébergements possibles, et c'est la seule chose qui les distingue côté
 * client :
 *
 * - **même origine** (développement, ou serveur classique servant le client) :
 *   ni adresse ni chemin particulier, la valeur par défaut du protocole suffit ;
 * - **fonctions Vercel** : le canal Socket.IO vit sous la route de la fonction,
 *   d'où `VITE_SOCKET_PATH`, posée par le `buildCommand` de `vercel.json` ;
 * - **serveur séparé et persistant** (Durable Object) : le client est servi
 *   ici, le canal vit ailleurs, d'où `VITE_CHANNEL_URL`.
 *
 * Ce dernier cas est celui qui supprime le plafond de durée : une connexion
 * n'est bornée que parce qu'elle est tenue dans une invocation de fonction. Un
 * processus qui écoute sur un port n'a pas d'invocation, donc pas de plafond —
 * le serveur reste autoritaire, et rien n'est concédé à la triche.
 *
 * Décidé au build, jamais à l'exécution : c'est une propriété du déploiement,
 * et une fonction pure se teste sans monter le moindre socket.
 */

import { CHANNEL_PATH, SOCKET_PATH_STANDALONE } from '@lutom/engine';

export interface SocketTarget {
  /** L'origine à joindre, ou `undefined` pour rester sur celle de la page. */
  url: string | undefined;
  path: string;
}

/** Une valeur de build utilisable, ou rien. */
function text(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim();
  return clean.length > 0 ? clean : undefined;
}

export function socketTarget(env: {
  VITE_CHANNEL_URL?: unknown;
  VITE_SOCKET_PATH?: unknown;
}): SocketTarget {
  // La barre finale ferait doubler le séparateur une fois le chemin ajouté.
  const url = text(env.VITE_CHANNEL_URL)?.replace(/\/+$/, '');

  // Une adresse séparée signifie canal natif : son chemin est le sien, et rien
  // ne peut l'écraser. `VITE_SOCKET_PATH` décrit où vit Socket.IO **sur la même
  // origine** — c'est le `buildCommand` de `vercel.json` qui pose
  // `/api/socket` — donc elle n'a aucun sens sur un autre hôte. L'avoir laissée
  // passer, dans un jeu voisin, envoyait le client frapper une porte que le
  // Worker ne sert pas : la connexion ne s'ouvrait jamais, en production.
  if (url !== undefined) return { url, path: CHANNEL_PATH };

  return { url: undefined, path: text(env.VITE_SOCKET_PATH) ?? SOCKET_PATH_STANDALONE };
}

/**
 * L'adresse absolue du canal natif.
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
