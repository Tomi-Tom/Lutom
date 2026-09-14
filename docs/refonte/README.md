# La refonte — Lutom

Ce dossier est la copie, dans ce dépôt, de ce que la refonte de la collection
a produit pour ce jeu. L'original et les onze autres vivent dans le dépôt
[`Tomi-Tom/mini-games-docs`](https://github.com/Tomi-Tom/mini-games-docs),
sous `docs/refonte/`.

| Document | Ce qu'il contient |
|---|---|
| [`audit.md`](audit.md) | L'audit du 8 septembre 2026 : chiffres, défauts par gravité, ce qu'il ne faut pas casser, direction d'identité |
| [`plan.md`](plan.md) | Le plan d'implémentation, tâche par tâche, avec ses tests, ses commandes et ses commits |
| [`synthese-collection.md`](synthese-collection.md) | Ce que les douze audits disent ensemble, le système commun `@tombp/arcade`, l'ordre des paliers |
| [`decisions.md`](decisions.md) | Les questions posées à Tom et sa réponse du 8 septembre : **les défauts des plans, partout** |




## Où en est-on

**`@tombp/arcade` est passé en 0.1.1 le 14 septembre 2026 au soir** (le bouton
de son suit le bus hors React, le réglage traverse les sous-domaines par
cookie) ; le contournement `deps.server.inline` dans `vite.config.ts` n'a
plus lieu d'être et a été retiré.

**Vague 1, lancée le 8 septembre 2026, terminée le 9 septembre 2026.** Le
périmètre de cette vague pour ce dépôt : les parties 1, 2 et 4 du plan
(corrections qui rendent le jeu vrai, socle de test de rendu, rythme). Elles
sont faites.

**Commits de la vague 1** (chacun est une tâche du plan, testée) :

- `c6367bc` Ne propose plus quatre coups identiques quand un seul choix existe — tâche 1.1
- `fc5ffee` Détecte une coupure réseau par battement plutôt que d'attendre 25 s — tâche 1.2
- `684d2fb` Ne charge le moteur 3D du dé qu'une fois une table rejointe — tâche 1.3
- `e969768` Installe jsdom et @testing-library/react dans le client — tâche 2.1
- `454f0ab` Extrait la traduction position → libellé de coup, et la teste — tâche 2.2
- `124494b` Ajoute le premier test de rendu, adapté au coup unique qui se joue tout seul — tâche 2.3
- `18889b6` Règle la partie par défaut sur dix minutes plutôt que cinquante — tâche 4.1
- `5ff295e` Ajoute les trois formules de partie et leur durée mesurée — tâche 4.2

**Vague 2, ouverte le 13 septembre 2026** : les parties 3 (paquet commun) et 5
(identité et motion). `@tombp/arcade` n'est toujours pas publié sur npm — le
client le consomme depuis `vendor/tombp-arcade-0.1.0.tgz`, déclaré en `file:`
dans `package.json`, et c'est ce qui a permis d'ouvrir la partie 3 sans
attendre la publication.

**Commits de la vague 2** :

- `5121060` Ajoute @tombp/arcade et le fil TBP-003 sur l'onglet — tâche 3.1
- `8628d62` Remplace le lien retour maison par le LienArcade du système commun — tâche 3.2
- `05a9c76` Ajoute le bouton de son commun sur les trois écrans — tâche 3.3
- `94e2cf7` Rouvre le tube du hub à l'arrivée sur la table — tâche 3.4
- `95688d5` Pose l'écran de fin dans le cadre commun, podium conservé — tâche 3.6
- `0ac8f05` Change la palette du bois verni pour l'hippodrome de poche — tâche 5.1
- `5b6bb25` Passe la typographie sur Google Fonts, Archivo et Archivo Black — tâche 5.2
- `9388b80` Redessine l'accueil en dos de boîte, ajoute Courir seul — tâches 3.5 et 5.3
- `47a8ff9` Remplace les huit interrupteurs par trois formules, corrige deux cibles tactiles — tâche 5.4
- `b7abab6` Donne au plateau bureau 60 % de la hauteur, empêche le bandeau de tour de disparaître — tâche 5.5
- `a30fbe4` Ajoute Revanche courte à l'écran de fin — tâche 5.6
- `fedb206` Supprime le voile du dé : la table reste lisible pendant le jet — tâche 5.7
- `66e9551` Anime chaque case parcourue comme un petit bond — tâche 5.8
- `ff2bf06` Ajoute la cloche de départ à la sortie d'écurie — tâche 5.9
- `ce3a667` Allume les marches restantes d'un cheval en échelle — tâche 5.11

**Commits de la vérification du 14 septembre au soir** (voir la section
suivante) : `6c4c8af`, `8e1eeef`, `d3055a2`.

**Rien en cours :** l'arbre de travail est propre. Vérifié le 14 septembre
2026 : `npm run typecheck` passe, `npm run test` passe (157 tests moteur, 54
serveur, 105 client, soit 316), `npm run build` passe. Aucun commit n'est
poussé.

**Ce qui reste**, dans l'ordre du plan :

- les signatures qui manquent — 5.10 la prise, 5.12 la photo-finish, 5.13
  l'ardoise à volets, 5.14 le tapis qu'on déroule ;
- le son — 5.15 le moteur audio, 5.16 les bruitages branchés sur les
  évènements ;
- toute la partie 6 : vérification finale, audit mobile, automate de partie
  complète, captures, palette de la cartouche du hub, puis le push.

**Deux notes de tenue du plan :** les cases des tâches des parties 1, 2 et 4
n'ont jamais été cochées dans `plan.md`, alors que le journal de vague 1
(`53f28d3`) les donne pour finies — se fier aux commits ci-dessus plutôt qu'aux
cases pour ces parties. Et l'étape 3 de la tâche 5.11 disait `HOME - position`
là où le nombre de marches devant un cheval vaut `HOME - 1 - position` ; elle a
été corrigée en même temps que la tâche.

## Vérifié en ligne le 14 septembre 2026 au soir

Première vérification **visuelle** de ce dépôt : jusqu'ici, chaque tâche était
close sur un test de rendu vert, jamais sur une capture. Parcours joué au
navigateur (Playwright, sans tête), en local sur le client buildé et en
production sur `https://ludotom.tombp.fr`, aux formats 390×844, 820×1180 et
1280×800. Captures et journaux hors dépôt (`scratchpad/verif/Lutom/`).

**Ce qui marche, vu à l'écran.** Accueil (0 canevas WebGL, 0 erreur console,
aucune requête ≥ 400, aucun débordement horizontal à aucun des trois formats,
aucune cible sous 44 px) ; « Courir seul contre les robots » ; le salon et ses
trois formules avec leur durée mesurée, « Course courte » présélectionnée,
« Régler à la main » replié ; une partie complète à quatre menée **jusqu'au
podium en 194 s** ; l'écran de fin (podium, REJOUER · ARCADE · PARTAGER,
REVANCHE COURTE, QUITTER LA TABLE) ; le lien vers l'arcade sur l'accueil et à
la fin, **nulle part** pendant le jeu ; le bouton de son sur les trois écrans ;
le fil `TBP-003` sur l'onglet. La cloche de départ sonne **au-dessus d'une
seule écurie** et se relit droite sur un plateau tourné (contre-rotation
`rotate(-180 …)` observée dans le DOM et à l'écran). Les marches de l'échelle
s'allument bien au nombre de pas restant devant le cheval. La table n'est plus
voilée que **12,2 % du temps** contre 65 % à l'audit.

**Ce qui était cassé, et qui est réparé.**

- `6c4c8af` **Le multijoueur en ligne ne fonctionnait pas.** Le canal de
  production est un Worker Cloudflare déployé à part de Vercel ; il est plus
  ancien que le client et répond « Demande inconnue » au battement applicatif
  (`ping`, tâche 1.2). Le client prenait ce refus pour une coupure, refermait
  sa socket toutes les trois secondes et perdait la table à chaque
  reconnexion : « Aucune table avec ce code », y compris pour l'hôte. Le défaut
  est dans le battement — un refus est une réponse, seul le silence vaut
  coupure. Corrigé côté client, prouvé contre le Worker de production.
- `8e1eeef` **Archivo Black était chargée et n'habillait rien.** `.affiche`
  existait depuis la tâche 5.2, posée sur aucune classe : « LUTOM » et
  « GAGNÉ » s'affichaient en Archivo ordinaire.
- `d3055a2` **La cloche débordait sa pose** : 720 ms de balancement dans un
  battement de 380 ms, entrée en ressort sans durée. On voyait un reflet, pas
  une cloche.

**Ce qui reste cassé et qui n'est pas de ce dépôt.** Le **Worker de production
n'a pas été redéployé depuis le 8 septembre** : `wrangler deploy` depuis
`packages/worker` (identifiants Cloudflare de Tom). Le correctif `6c4c8af`
rend le jeu jouable sans lui, mais les deux moitiés de la production restent
désaccordées.

**Ce qui reste à décider** (aucune supposition prise) :

1. **Le halo des marches d'échelle est presque invisible.** Il est peint en
   `--laiton-sur-ardoise` (`#f5cc6b`) sur un plateau de tôle crème, et
   `anim/contraste.test.ts` exige justement que cette paire reste **sous
   3:1** — mesuré 1,25:1. Cinq autres marques du plateau (l'étoile de
   l'arrivée, le cadre du centre, l'anneau des coups jouables, le refuge) font
   la même chose. Basculer tout le plateau sur `--laiton-sur-tole` est un
   choix de peinture, pas une correction mécanique.
2. **Le plateau occupe 57,6 % de la hauteur en 1280×800**, pour une cible de
   60 % (tâche 5.5) : `packages/client/scripts/mesurer-plateau.mjs` échouerait.
3. **« Courir seul contre les robots » est sous la ligne de flottaison** en
   1280×800, sur l'accueil : le geste que l'audit réclamait demande de faire
   défiler pour être vu.
4. **Le dé roule dans le coin bas-droit de la fenêtre**, pas du plateau
   (`.dice-stage` est en `position: fixed`) : sur un bureau large, il est loin
   de la table qu'il concerne.

Deux notes d'outillage : `packages/client/scripts/mesurer-plateau.mjs` et les
scripts du plan (tâches 6.2 et 6.3) attendent un écran de fin annoncé « Fin de
la partie » ; le cadre commun écrit « GAGNÉ » / « PERDU » / « PARTIE
TERMINÉE ». Et `packages/client/src/components/BackToHub.tsx` n'est plus
importé nulle part depuis la tâche 3.2 : fichier orphelin.

## Reprendre (vague 2)

1. Les parties 1, 2, 3 et 4 sont terminées, la partie 5 est aux deux tiers. La
   suite est la **tâche 5.10** (la prise), puis la liste ci-dessus.
2. Continuer tâche par tâche, avec `superpowers:executing-plans` : le test
   d'abord, un commit par tâche, `npm run typecheck && npm run test && npm run
   build` toutes les cinq tâches (il n'y a pas de script `check` dans ce
   dépôt), push à la fin.
