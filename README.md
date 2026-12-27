# Lutom

**TBP-003** · Les petits chevaux en ligne, de 2 à 4 joueurs. On ouvre une table, on choisit les règles
de sa famille, on invite par un lien, on lance le dé.

- En ligne : https://ludotom.tombp.fr (attention : **ludo**tom, alors que le dépôt s'appelle Lutom)
- Statut : jouable, affiché dans l'arcade (https://arcade.tombp.fr)
- Dépôt : https://github.com/Tomi-Tom/Lutom

## Reprendre en 2 minutes

Prendre **Node 24**. `package.json` annonce « 20 ou plus », mais Vitest et Wrangler, dans les versions
verrouillées, demandent au moins 22.19.

```bash
npm install
npm run dev          # salon local sur le port 3002 + page sur http://localhost:5174
```

`npm run dev` compile le moteur, puis lance les deux ensemble. Séparément : `npm run dev:server`
et `npm run dev:client`. On peut jouer seul contre des robots, ajoutés depuis le salon.

Avant de livrer, dans cet ordre (le premier compile le moteur dont les tests ont besoin) :

```bash
npm run typecheck                      # les quatre paquets
npm test                               # moteur, serveur, client
npm run build                          # la page de production
npm run smoke:ws -w @lutom/server      # une partie de bout en bout sur un salon local
```

`npm run smoke:endurance` garde une connexion ouverte six minutes. Deux mesures au navigateur
(Playwright), avec `npm run dev` lancé à côté : `packages/client/scripts/mesurer-plateau.mjs` et
`packages/client/scripts/verifier-accueil.mjs`.

## Où est quoi

```
packages/
  engine/   les règles, en TypeScript pur : ni réseau, ni horloge
  server/   le salon : tables, robots, délais, tirage du dé. Partagé avec le worker
  worker/   le salon en production (Cloudflare Worker + Durable Object)
  client/   la page (React, Vite, Tailwind)
docs/       règles numérotées et décisions
vendor/     copie figée du paquet commun @tombp/arcade
```

À ouvrir en premier :

- **Règles** : `packages/engine/src/game.ts` (déroulé), `rules.ts` (variantes), `board.ts` (plateau)
- **Durées** : `packages/engine/src/pacing.ts`
- **Réseau** : `packages/engine/src/protocol.ts` (messages), `channel.ts` (connexion)
- **Serveur** : `packages/server/src/rooms.ts` (tables), `wire.ts` (branchement des messages)
- **Production** : `packages/worker/src/index.ts`, `store.ts` (sauvegarde des tables), `porte.ts` (sites admis, débit)
- **Page** : `packages/client/src/main.tsx`, `App.tsx`, puis `screens/Home.tsx`, `Lobby.tsx`, `Table.tsx`
- **Plateau et dé** : `packages/client/src/components/Board.tsx`, `packages/client/src/dice/`
- **État côté page** : `packages/client/src/lib/store.ts` et `queue.ts`
- **Décor et styles** : `packages/client/src/grenier/`, `packages/client/src/styles.css`

## Comment ça marche

1. Le joueur lance : la page envoie `game:roll`, puis `game:move` avec le cheval choisi, par WebSocket
   (une connexion qui reste ouverte) sur `/ws`.
2. **Le serveur tire le dé** et applique les règles avec `applyAction`. Le dé en 3D ne fait que mettre
   en scène une valeur déjà décidée.
3. Il renvoie un `sync` : l'état, les évènements et la liste des coups permis (`legalMoves`). La page ne
   calcule aucune règle.
4. Une file étale les évènements dans le temps, case par case, puis se recale sur le serveur.

**État.** Toutes les tables sont dans un seul Durable Object (un petit serveur à exemplaire unique chez
Cloudflare), qui les écrit dans son stockage : elles **survivent à un redéploiement**.

**Coupure.** Le navigateur garde un jeton (`lutom.tokens`) qui rend la place au retour. Un robot joue
pour l'absent après 15 s. Un joueur présent mais inactif est joué d'office après 20 s ; avant cela, la
page lance le dé toute seule au bout de 6 s. Une table vide disparaît après 15 min.

**Règles réglables.** Trois formules prêtes (courte par défaut) et huit variantes, fixées avant le
départ. Les tests citent les règles par leur numéro (`R…`), et un essai joue 2 000 parties complètes.

## L'univers et le téléphone

**Le téléphone a ses propres écrans**, dans `packages/client/src/poche/` (`poche.css` pour le style,
`telephone.ts` pour savoir si l'on est sur un téléphone). L'ordinateur et la tablette gardent les leurs.

**Un seul téléphone** : `packages/client/src/local/` fait tourner les règles dans la page, sans serveur ni
réseau, robots compris, et reprend la partie après un rechargement. Adresse directe : `#/ici`.

« Le Grenier » : un mercredi de pluie, une boîte de jeux ouverte sur le plancher, sous la lucarne.
Polices Gloock, IM Fell French Canon et Reenie Beanie, livrées avec le jeu.

La scène est dessinée à taille fixe puis mise à l'échelle : 1920 × 1080 en largeur, 1080 de large en
hauteur (`packages/client/src/grenier/Grenier.tsx` et `scene.ts`). Les ajustements aux petits écrans
sont dans `styles.css`.

Le dé utilise `@3d-dice/dice-box-threejs`, **version figée** : c'est le paquet retenu parce qu'il sait
imposer la face finale. Un dé en CSS prend le relais sans WebGL, si le chargement dépasse deux secondes,
ou si le visiteur a demandé moins d'animations.

## Mise en ligne

- **La page part toute seule** : chaque push sur `main` est reconstruit par Vercel (`vercel.json`).
- **Le serveur se déploie à la main**, après `npx wrangler login` une fois :

```bash
npm run build -w @lutom/engine && npm run deploy -w @lutom/worker
```

Santé du serveur : https://lutom-salon.yamstom-worker.workers.dev/health

Variables (noms seulement) : `VITE_CHANNEL_URL` (adresse du serveur, posée dans `vercel.json`),
`ORIGINES` (sites admis, dans `packages/worker/wrangler.jsonc`), `PORT` (salon local) ; pour les
essais, `LUTOM_BOT_DELAY_MS`, `LUTOM_HOLD_MS`, `LUTOM_CHANNEL_URL`.

## Pièges connus

- Si le protocole change, page et worker doivent partir ensemble : Vercel ne déploie pas le worker.
- `packages/worker/src/porte.test.ts` n'est lancé par aucune commande : le worker n'a pas de script `test`.
- Des fichiers d'essai sont restés dans le dépôt et ne servent pas au jeu : `packages/client/zz-repro.html`,
  `packages/client/src/zz-repro.tsx`, `packages/client/probe-motion.html`, `packages/client/ztmp-probe/`.
- Un cheval qui avance doit toujours fournir son trajet (`path` dans `pawn-moved`), sinon la page ne
  peut pas l'animer (décision D12).
- Changer une fiche au hub ne change rien ici tant que l'archive de `vendor/` n'est pas remplacée.

## Documentation, crédits

- [docs/RULES.md](docs/RULES.md) : les règles numérotées R1 à R153, citées par les tests
- [docs/DECISIONS.md](docs/DECISIONS.md) : les choix, et ce qui est volontairement laissé de côté
- [Licences des sons](packages/client/public/sounds/LICENCES.md) : tout est en CC0 (domaine public).
  Sons : Kenney.nl et contributeurs Freesound (mackxd, jakubp.jp, Flem0527, el_boss, zachrau, mht23SD,
  sdroliasnick, oggraphics, 1bob, miuziqa, NomadApe)
