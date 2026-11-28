# Lutom

Le jeu des petits chevaux, en ligne, de 2 à 4 joueurs. On ouvre une table, on
coche les règles de sa famille, on invite par un lien, et on lance le dé.

**En ligne :** https://ludotom.tombp.fr

## Ce qui distingue cette version

- **Les huit variantes se cochent avant de commencer.** Chaque famille joue les
  petits chevaux à sa façon, et la dispute commence toujours là : rebond ou pas
  à l'arrivée, sortie sur un 1 ou seulement sur un 6, barrage à deux chevaux.
  Tout est dit avant le premier lancer, et affiché en permanence pendant la
  partie.
- **Le dé est tiré par le serveur, jamais par le navigateur.** Le lancer 3D qui
  s'affiche est une mise en scène qui s'immobilise sur la valeur décidée par le
  serveur. Personne ne peut forcer un 6.
- **Le jeu ne fait pas attendre.** Le dé se relance tout seul après six secondes
  d'inaction, un coup qui est le seul possible se joue sans qu'on ait à cliquer,
  et le lancer dure une seconde et demie plutôt que trois.

## Commandes

```bash
npm install
npm run dev        # salon local sur 3002, client sur http://localhost:5174
npm run build      # moteur puis client
npm test           # les tests du moteur, du salon et du client
npm run typecheck  # les quatre paquets
```

## Structure

```
packages/engine/   Les règles. TypeScript pur, sans dépendance, sans réseau.
                   applyAction(state, action, rng) rend un nouvel état et la
                   liste des évènements qui décrivent ce qui vient de se passer.
packages/server/   L'autorité. Tables, sièges, robots, minuteries, et le tirage
                   des dés. Valide chaque coup contre le moteur.
                   Partagée avec le Worker, plus un salon Node local.
packages/client/   L'affichage. Ne décide de rien, se contente de mettre en
                   scène les évènements que le serveur lui envoie.
packages/worker/   Le salon en production : Worker Cloudflare + Durable Object.
docs/RULES.md      Les règles numérotées R1 à R153. Les tests les citent.
docs/DECISIONS.md  Les arbitrages, et ce qui est volontairement hors périmètre.
```

## Où vit une partie

La page est servie par Vercel, rebâtie à chaque poussée sur `main` ; son build
pose `VITE_CHANNEL_URL` (dans `vercel.json`), l'adresse du Worker Cloudflare
`lutom-salon`. Les tables vivent dans un seul Durable Object, qui importe le
câblage (`wire.ts`), le gestionnaire et la façade `ChannelIO` de
`@lutom/server` tels quels, et range les tables dans son stockage. Le canal est
un WebSocket nu sur `/ws`.

En développement, `npm run dev` lance un petit salon Node sur `ws` (port 3002,
`packages/server/src/app.ts`) qui monte la même façade et le même câblage : le
protocole est identique à celui du Worker. Vite relaie `/ws` jusqu'à lui, le
client n'a rien à configurer.

Le worker se déploie depuis `packages/worker` (`npx wrangler deploy`) ; sa santé
se lit sur `https://lutom-salon.yamstom-worker.workers.dev/health`.

## Comment c'est tenu

Le moteur est la seule source de vérité sur les règles. Le serveur ne les
réimplémente pas, le client encore moins : il reçoit `legalMoves` tout calculé
et n'a plus qu'à allumer les cases correspondantes.

Les tests citent les règles par leur numéro, ce qui rend une régression facile à
relier à la ligne de `RULES.md` qu'elle viole. Par-dessus, un test de robustesse
joue deux mille parties complètes sur toutes les combinaisons de variantes
autorisées et vérifie qu'aucune ne se bloque ni ne s'éternise. Il a été validé
par mutation : quand on casse volontairement une règle, il échoue.

Le client sépare deux vérités qu'on serait tenté de confondre. L'état du serveur
dit ce qui est permis ; l'état affiché, volontairement en retard, dit ce qu'on
voit. Sans cette séparation, un cheval arriverait à destination avant d'avoir
traversé les cases. Une file d'attente étale les évènements dans le temps, un
battement par case parcourue, et se recale sur le serveur à la fin de chaque
lot — ce qui la rend insensible à une reconnexion ou à un évènement manqué.

## Le dé

`@3d-dice/dice-box-threejs`, en version figée, est le seul paquet qui sait
imposer la face finale d'un lancer physique. Il simule le jet hors écran,
regarde sur quelle face le dé s'arrête, réétiquette le dé, puis rejoue la même
physique à l'écran. Le résultat est donc celui du serveur, avec une trajectoire
crédible et différente pour chaque joueur.

Un cube en CSS prend le relais automatiquement si le navigateur n'a pas de
WebGL, si l'initialisation traîne au-delà de deux secondes, ou si le visiteur a
demandé à réduire les animations. Les deux passent par la même interface : rien
d'autre dans l'application ne sait lequel des deux est à l'écran.
