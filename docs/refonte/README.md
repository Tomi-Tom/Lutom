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
sont faites. Les parties 3, 5 et 6 (paquet commun, identité et motion,
vérification finale) forment la vague 2, qui attend la publication de
`@tombp/arcade`.

**Commits terminés dans cette vague** (chacun est une tâche du plan, testée) :

- `c6367bc` Ne propose plus quatre coups identiques quand un seul choix existe — tâche 1.1
- `fc5ffee` Détecte une coupure réseau par battement plutôt que d'attendre 25 s — tâche 1.2
- `684d2fb` Ne charge le moteur 3D du dé qu'une fois une table rejointe — tâche 1.3
- `e969768` Installe jsdom et @testing-library/react dans le client — tâche 2.1
- `454f0ab` Extrait la traduction position → libellé de coup, et la teste — tâche 2.2
- `124494b` Ajoute le premier test de rendu, adapté au coup unique qui se joue tout seul — tâche 2.3
- `18889b6` Règle la partie par défaut sur dix minutes plutôt que cinquante — tâche 4.1
- `5ff295e` Ajoute les trois formules de partie et leur durée mesurée — tâche 4.2

**Rien en cours :** l'arbre de travail est propre. Vérifié le 13 septembre
2026 : `npm run typecheck` passe, `npm test` passe (157 tests moteur, 54
serveur, 80 client). Aucun commit n'est poussé.

**Une note pour la vague 2 :** `anim/formules.ts` (tâche 4.2) n'est encore
référencé par aucun écran ; c'est la tâche 5.4 (le salon aux trois formules)
qui le câble.

## Reprendre (vague 2)

1. Les parties 1, 2 et 4 sont terminées. La suite est la **partie 3**, qui
   attend que `@tombp/arcade` soit publié (voir `synthese-collection.md` et
   `decisions.md`).
2. Quand elle s'ouvre, continuer tâche par tâche, avec
   `superpowers:executing-plans` : le test d'abord, un commit par tâche,
   `npm run check` toutes les cinq tâches, push à la fin.
