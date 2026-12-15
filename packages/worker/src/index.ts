/**
 * Lutom dans un Durable Object.
 *
 * Raison d'être : **supprimer le plafond de 300 s**. Une connexion n'était
 * bornée que parce qu'elle vivait dans une invocation de fonction Vercel ; un
 * Durable Object n'a pas d'invocation, donc pas de plafond. Or une partie de
 * petits chevaux à quatre dépasse allègrement cinq minutes : c'est le format
 * normal du jeu, pas un cas limite.
 *
 * ## Un objet par jeu, pas un par table
 *
 * Un Durable Object par table serait le dessin canonique — un salon, un
 * écrivain, aucune concurrence. Mais le client se connecte **avant** de savoir
 * à quelle table il va : il faudrait revoir tout le flux d'accueil pour
 * n'ouvrir la connexion qu'une fois le code connu.
 *
 * Un objet unique évite ce détour : le serveur y tourne tel quel, avec son
 * gestionnaire multi-tables, et le client n'a rien à apprendre. L'objet est
 * monofilaire, donc deux actions ne s'y croisent jamais.
 *
 * Si le jeu devenait populaire au point de saturer cet objet, la sortie est
 * connue : répartir sur plusieurs objets selon la première lettre du code.
 *
 * ## Ce qui n'est pas fait
 *
 * L'**hibernation** n'est pas activée. Tant qu'une connexion est ouverte,
 * l'objet reste éveillé et sa durée est comptée : le palier gratuit offre
 * ~28 heures d'objet éveillé par jour, ce qui couvre largement le trafic
 * actuel, mais pas un onglet oublié ouvert pendant des semaines. L'activer
 * demande de reconstruire la façade après chaque éviction et de sortir toutes
 * les échéances dans l'état ; ce chantier ne touchera ni le protocole ni le
 * client.
 */

import { CHANNEL_PATH } from '@lutom/engine';
import { ChannelIO, wireGame, type MinimalIO } from '@lutom/server';

import { Debit, FERMETURE_DEBIT, origineAdmise } from './porte.js';
import { DurableRoomStore } from './store.js';

export interface Env {
  SALON: DurableObjectNamespace;
  /** Les pages admises à ouvrir le canal (voir `porte.ts`). */
  ORIGINES?: string;
}

/**
 * Le nom de l'unique objet.
 *
 * `idFromName` est déterministe : toutes les connexions atterrissent sur le
 * même objet, d'où qu'elles partent. C'est ce qui remplace la `Map` de
 * l'ancien serveur — sauf qu'ici l'objet est unique, là où une fonction se
 * dupliquait à la demande et éparpillait les tables entre des processus qui ne
 * se voyaient pas.
 */
const SINGLETON = 'salon';

export class Salon implements DurableObject {
  private readonly io = new ChannelIO();

  constructor(state: DurableObjectState) {
    const wired = wireGame(this.io as unknown as MinimalIO, {
      // Les tables vivaient dans une `Map` et disparaissaient au moindre
      // redéploiement. Le stockage de l'objet vit à côté de l'état : pas de
      // service tiers, pas de palier à surveiller.
      store: new DurableRoomStore(state.storage),
    });

    // Reprendre les tables **avant** de servir quoi que ce soit : sans ce
    // verrou, une première connexion pourrait créer une table pendant la
    // relecture et se faire recouvrir par la version du disque.
    void state.blockConcurrencyWhile(async () => {
      const count = await wired.manager.restore();
      if (count > 0) console.log(`${String(count)} table(s) reprise(s) du stockage`);
    });
  }

  fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Ce point d’entrée attend une connexion WebSocket', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const session = this.io.attach(
      {
        send: (data) => {
          // Une socket qui se ferme pendant qu'on lui parle n'est pas une
          // erreur : la fermeture suit et fera le ménage.
          try {
            server.send(data);
          } catch {
            /* rien à faire de plus */
          }
        },
        close: () => {
          server.close();
        },
      },
      // L'adresse réelle du client, telle que Cloudflare la connaît. Elle ne
      // sert qu'au bridage des créations de table.
      request.headers.get('CF-Connecting-IP') ?? '',
    );

    // Une connexion ne se termine qu'une fois, qu'on la coupe ou qu'elle parte.
    let fini = false;
    const bye = (): void => {
      if (fini) return;
      fini = true;
      session.close();
    };

    // Le seau de jetons de cette connexion (voir `porte.ts`).
    const debit = new Debit();
    server.addEventListener('message', (event: MessageEvent) => {
      if (fini) return;
      if (!debit.accepter()) {
        server.close(FERMETURE_DEBIT, 'debit');
        bye();
        return;
      }
      session.receive(String(event.data));
    });

    server.addEventListener('close', bye);
    server.addEventListener('error', bye);

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return Response.json({ ok: true });
    }

    // Le chemin du canal est celui du canal, et rien ne l'écrase : un jeu
    // voisin a payé en production un chemin écrasé par une variable de build.
    if (url.pathname !== CHANNEL_PATH) {
      return new Response('Rien ici', { status: 404 });
    }

    if (!origineAdmise(request.headers.get('Origin'), env.ORIGINES)) {
      return new Response('Origine refusée', { status: 403 });
    }

    return env.SALON.get(env.SALON.idFromName(SINGLETON)).fetch(request);
  },
};
