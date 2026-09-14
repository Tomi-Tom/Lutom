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

## Reprendre (vague 2)

1. Les parties 1, 2, 3 et 4 sont terminées, la partie 5 est aux deux tiers. La
   suite est la **tâche 5.10** (la prise), puis la liste ci-dessus.
2. Continuer tâche par tâche, avec `superpowers:executing-plans` : le test
   d'abord, un commit par tâche, `npm run typecheck && npm run test && npm run
   build` toutes les cinq tâches (il n'y a pas de script `check` dans ce
   dépôt), push à la fin.
