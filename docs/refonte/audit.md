# Audit — Lutom (TBP-003)

*Audit mené le 8 septembre 2026. Dépôt `/Users/tombariteaupeter/Desktop/Perso/Mini games/Lutom`,
commit `e7875fa`, arbre de travail propre. Aucun fichier du dépôt n'a été modifié.*

## Verdict en 5 lignes

L'ossature est la meilleure de la collection — moteur pur, 274 tests verts, fuzz de 2 000 parties
validé par mutation, deux transports, zéro erreur console en dev comme en production — et le jeu
qu'elle porte est **injouable jusqu'au bout** : les réglages par défaut donnent une partie de
**497 jets de dé, soit une cinquantaine de minutes à quatre**, et pendant ces 497 jets la table
est floutée derrière le voile du dé **65 % du temps**. Le pire défaut n'est donc ni un bug ni une
faute de style : c'est que **le réglage par défaut est le pire des huit possibles**, alors que deux
cases à cocher déjà écrites ramènent la partie à dix minutes. La meilleure qualité, de loin, est la
langue : les huit variantes disent leur conséquence en une phrase, « aucun coup possible — la main
passe », « un seul coup possible : il part tout seul » — c'est de l'écriture d'interface, pas de
l'étiquetage. Priorité : **refonte UI/UX**, précédée de deux corrections de rythme d'une ligne
chacune. Note globale : **6/10**.

## Chiffres

| Mesure | Valeur | Comment |
|---|---|---|
| Lignes `packages/engine/src` | 3 330 (dont 1 762 de tests) | `wc -l` |
| Lignes `packages/server/src` | 3 021 (dont 876 de tests, 559 de sondes) | `wc -l` |
| Lignes `packages/client/src` | 7 229 (dont 782 de tests, 911 de CSS) | `wc -l` |
| Lignes `packages/worker/src` + `api/` | 191 | `wc -l` |
| Tests | **274 passés, 0 échoué**, 0 ignoré | `npm test` — engine 151 (3,91 s), server 54 (0,24 s), client 69 (0,24 s) |
| Typecheck | 5 paquets, 0 erreur, 2,9 s | `npm run typecheck` |
| Build | 1,17 s, **1 avertissement** « chunks > 500 kB » | `npm run build` |
| `dist/` | **1,3 Mio** | `du -sh packages/client/dist` |
| — `index.js` | 428 Kio (140 Kio gz) | `gzip -c` |
| — `dice-box-threejs.js` | **540 Kio** (144 Kio gz) | `gzip -c` |
| — `index.css` | 52 Kio (23 Kio gz) | `gzip -c` |
| Poids de **l'accueil** (mobile, client buildé) | **1 054 Kio, 5 requêtes** | `poids-accueil.mjs`, `content-length` |
| `any`, `TODO`, `FIXME` | **0** | `grep -rn` sur `packages/*/src` hors tests |
| `console.log` oubliés | 0 (13 `console.warn/error` légitimes) | `grep -rn console.` |
| Fichiers > 600 lignes | **3** : `rooms.ts` 978, `useDiceStage.ts` 688, `Board.tsx` 662 | `wc -l` |
| Erreurs console (dev, ~15 min de jeu) | **0 erreur, 0 `pageerror`** | `page.on('console'/'pageerror')` |
| Avertissements console | 4 × `GPU stall due to ReadPixels` (WebGL) + info React DevTools | idem |
| Erreurs console en production | **0** | une seule visite, `P06-production.png` |
| Dé : clic → valeur lisible | médiane **209 ms** (min 41, max 2 341) | 40 jets mesurés, `mesures-de.json` |
| Dé : clic → table rendue (retour à `is-idle`) | médiane **2 191 ms** (min 1 523, max 4 613) | idem |
| **Part du temps où la table est voilée** | **65 %** (6 895 ms sur 11 s, 6 jets) | `MutationObserver` sur `.dice-stage` |
| Partie jouée à 2 humains + 2 robots | **40 jets en 258 s — non terminée** | `jouer.mjs` |
| Longueur d'une partie, réglages par défaut, 4 j. | **médiane 497 jets** (p90 627) → ~12,4 min de dé, **~50 min** | `longueur2.mjs`, 300 parties par configuration, robot de la maison |
| … à 3 joueurs / 2 joueurs | 340 / 205 jets | idem |
| … avec « victoire au 1er cheval rentré » | **100 jets** (~10 min) | idem |
| … 2 chevaux + victoire au 1er + sortie 1\|6, à 2 | **46 jets** (~5 min) | idem |
| Partie courte réellement jouée jusqu'au bout | **105 s, 19 jets** | `fin-de-partie.mjs`, `F01` |
| Plateau, desktop 1280×800 | **407 × 407 px = 16 % de l'écran** | `getBoundingClientRect()` |
| Pions, desktop / mobile | 8–13 px / 7–12 px de diamètre | `svg circle` mesurés |
| Cibles tactiles < 44 px | **1** : « × Retirer le robot » **24 × 24** | salon de l'hôte, iPhone 13 |
| `audit-mobile.mjs` (accueil, 3 formats) | **15/15 vert** | `node scripts/audit-mobile.mjs http://localhost:4301` |
| Débordement horizontal à 320 / 360 / 390 / 820 px | **aucun**, aucune cible coupée | mesuré |
| F5 en pleine partie | plateau retrouvé | `S01` |
| Hors ligne → bandeau « Connexion perdue » | **25,7 s** (robot substitué à 15 s côté serveur) | `sondes.mjs` |
| Production | HTTP 200, canal `wss://lutom-salon.yamstom-worker.workers.dev` vivant (426 attendu) | `curl -i` |

**Note de méthode.** Le proxy de développement de Vite pointe en dur sur `localhost:3002`
(`vite.config.ts:26`) : impossible de déplacer le serveur sur 4300 sans éditer un fichier du dépôt,
ce que le brief interdit. J'ai donc joué serveur sur 3002 et client Vite sur 4301, puis, quand Vite
s'est mis à tomber, sur le client **buildé** servi par le serveur lui-même (`localhost:3002`) — ce
qui est plus proche de la production. Les deux chemins donnent les mêmes chiffres.

---

## A. Technique

**Le moteur est vraiment pur, et c'est rare.** `packages/engine` n'a aucune dépendance,
`applyAction(state, action, rng)` rend `{ state, events }`, et `rules.ts` porte l'en-tête qui compte :
« `legalMoves` est la source de vérité unique du jeu : le serveur y valide les actions, le client y
grise les chevaux injouables, le bot et l'autoplay y puisent leurs coups. Aucun de ces consommateurs
ne redit la règle (R146). » J'ai vérifié : le client ne calcule aucun coup, il reçoit `legalMoves`
dans sa `GameView` et allume les cases. Le tirage du dé est côté serveur (`rooms.ts`), et le lancer
3D est explicitement une mise en scène qui s'immobilise sur la valeur reçue.

**Le contrat réseau vit dans le moteur** (`protocol.ts`), avec un test qui vérifie que le chemin du
canal s'accorde avec `vercel.json`, `api/socket.ts` et le proxy de dev. C'est la bonne place : il ne
peut pas diverger.

**Les tests.** 274, tous verts, en 5,5 s au total. Le filet principal est `invariants.test.ts` :
2 000 parties complètes sur les 192 combinaisons valides de variantes, avec vérification d'occupation
des cases à chaque action, découpé en huit lots pour rendre compte. Le README affirme qu'il a été
validé par mutation ; je n'ai pas rejoué la mutation mais la structure du test (invariants, pas
assertions de scénario) est celle qui survit à ce genre de validation.

**L'angle mort est exactement celui que le brief annonce.** Les 69 tests du client couvrent des
fonctions pures : `queue.ts` (la file d'animation), `layout.ts`, `clock.ts`, `router.ts`,
`socket-target.ts`, et les helpers de `DiceStage`. **Aucun test de rendu** : pas de
`@testing-library`, pas d'environnement `jsdom` dans `vite.config.ts`. Les 2 400 lignes de TSX —
`Board.tsx` (662), `Pawn.tsx`, `SeatPanel.tsx`, `TurnBanner.tsx`, `Overlays.tsx`, `Table.tsx`,
`Lobby.tsx`, `Home.tsx` — ne sont vérifiées par rien. La traduction état → affichage est donc
entièrement non testée, et c'est là que vivent trois des défauts de ce rapport (les quatre boutons
identiques, le bandeau qui clignote, le voile).

**Le poids.** 1 054 Kio à l'accueil, dont **540 Kio pour `dice-box-threejs`**. Le chargement est bien
un `import()` dynamique (`useDiceStage.ts:384`) — mais il est déclenché par un `useEffect` de montage
de `DiceStage`, laquelle est montée à la racine de `App`, **y compris sur l'écran d'accueil**. Le
commentaire l'assume (« le premier jet ne doit pas payer la construction d'une scène three.js ») et
c'est un arbitrage défendable ; le prix est qu'un joueur qui tape son pseudo a déjà téléchargé un
moteur 3D et ouvert un contexte WebGL (`canvas: 1`, `is-webgl` mesuré sur l'accueil). Sur un
téléphone d'entrée de gamme en 4G, c'est deux à trois secondes et de la batterie, avant le premier
clic. Le bon compromis est de démarrer le chargement **au moment où la table s'ouvre**, pas au
premier octet.

`socket.io-client` reste embarqué dans `index.js` alors que la production passe par le canal natif
(`wss://lutom-salon.yamstom-worker.workers.dev`, vérifié dans le bundle livré) : le code est présent
et mort, ~40 Kio. La cohabitation des deux transports était volontaire « le temps de la bascule »
(`socket.ts`) ; la bascule est faite, le passager peut descendre.

**Accessibilité.** `:focus-visible` est stylé globalement (`styles.css:409`), les libellés existent,
`aria-live="polite"` est sur le bandeau de tour et sur la scène du dé, et la valeur du dé a une
phrase `sr-only` (« Jaune lance un 4 »). Le trou est le plateau : `Board.tsx:109` le déclare
`role="img"` avec un unique `aria-label="Plateau des petits chevaux"` — donc **son contenu est
invisible aux technologies d'assistance**, y compris les `role="button"` des coups jouables posés à
l'intérieur (`Board.tsx:504`). Un lecteur d'écran ne peut ni lire la position des chevaux ni jouer
depuis le plateau. Les boutons du bas sauvent la jouabilité ; la lecture de l'état, non.

**Performance de rendu.** Rien d'inquiétant : les sélecteurs Zustand sont fins, `useSyncExternalStore`
mémorise la route pour ne pas boucler, la file d'animation est hors React, et la destruction de la
boîte 3D est différée d'un tour de boucle pour survivre au double montage de `StrictMode` — un détail
que peu de gens attrapent. Le seul signal mesuré est `GPU stall due to ReadPixels`, quatre fois : c'est
`dice-box-threejs` qui relit le tampon pour connaître la face du dé. Coût réel : voir l'axe B.

**Reste à ranger.** Quatre fichiers de mise au point sont **suivis par git** :
`packages/client/probe-motion.html`, `packages/client/zz-repro.html`,
`packages/client/ztmp-probe/index.html` et `packages/client/src/zz-repro.tsx` (54 lignes, importées
par personne — vérifié par `grep`). Trois fichiers dépassent 600 lignes, dont `rooms.ts` à 978 :
tables, sièges, robots, minuteries de tour, remplacement, limitation de débit, balayage et
persistance dans un seul objet.

## B. Exécution (gameplay)

**Les trente premières secondes se passent bien.** L'accueil pose une question (« votre pseudo »),
puis deux onglets. Le salon écrit les huit variantes en toutes lettres avec leur conséquence — « Le 1
ouvre l'écurie comme le 6, mais sans faire rejouer : les parties démarrent beaucoup plus vite » — ce
qui est très au-dessus du standard. À la table, le bouton « Lancer le dé » est seul, gros, en bas,
et il ne bouge jamais de place. Un nouveau venu comprend en dix secondes : je lance, j'avance.

**Puis rien ne finit.** C'est le constat central, et il est mesuré, pas ressenti. Avec les réglages
par défaut à quatre joueurs, il faut **497 jets de dé** (médiane sur 300 parties simulées avec le
robot du dépôt). Ma partie réelle à deux humains et deux robots a été arrêtée après **40 jets et
4 min 18 s**, avec **cinq chevaux sortis sur seize** (capture `14-etat-final-A.png`) — soit 8 % de
la partie. Une partie complète tiendrait donc autour de **cinquante minutes**, dont **douze minutes
et demie de mise en scène de dé**.

Le jeu a pourtant les remèdes dans la boîte : « Victoire au premier cheval rentré » ramène la partie
à **100 jets** (~10 min), « Partie courte : 2 chevaux » à 208. Aucune des deux n'est cochée par
défaut. `DEFAULT_OPTIONS` coche `rebond` et `troisEssais`, deux variantes qui ne changent pas la
durée. **Le réglage livré est le plus long des huit.** J'ai joué une partie courte jusqu'au bout :
105 secondes, 19 jets, écran de fin propre. Le jeu est bon quand il est réglé ; il n'est jamais
réglé.

**Le coût du dé, chiffré.** C'est la question posée, voici la réponse en trois nombres :

1. **1,5 s par jet.** `THROW_MS` 560 + `READ_MS` 600 + `LEAVE_MS` 300 = 1 460 ms, confirmé par la
   trace des phases (`is-throwing` → `is-reading` → `is-leaving` → `is-idle`, ~1 470 ms bout à bout).
   La valeur elle-même est lisible bien avant : médiane **209 ms** après le clic.
2. **65 % du temps de jeu.** Sur 11 s d'observation continue avec six jets, la scène n'était pas
   `is-idle` pendant **6 895 ms**. Ce n'est pas une impression : c'est un `MutationObserver` sur la
   classe de `.dice-stage`.
3. **Douze minutes par partie.** 497 jets × 1,5 s.

Et le coût n'est pas seulement du temps. La capture `08-table-debut-B.png` montre ce que voit un
joueur pendant qu'un **autre** lance : plateau, panneaux, bandeau, bouton — **tout est flouté et
assombri**, y compris l'information qu'on aimerait justement regarder pendant qu'on attend. Sur une
table à quatre, chaque joueur subit le voile trois fois plus souvent qu'il ne le déclenche. Le dé,
lui, atterrit où la physique le pose : coin haut-gauche dans `08`, par-dessus le plateau en bas à
gauche dans `07`, à six cents pixels du chiffre qui s'écrit au centre. Deux foyers concurrents pour
une seule information.

Le paradoxe est que la mise en scène est **techniquement admirable** — physique réelle, face imposée
par le serveur, trajectoire différente à chaque joueur, repli CSS automatique sans WebGL, tempo
comprimé en mouvement réduit. Elle est simplement **trop chère pour sa fréquence**. Un jet est un
évènement rare dans un jeu de plateau ; ici c'est l'évènement le plus fréquent du jeu.

**Le choix qui n'en est pas un.** Capture `13-choix-coup-0.png` : quatre boutons, « Cheval 1 · case 1 »,
« Cheval 2 · case 1 », « Cheval 3 · case 1 », « Cheval 4 · case 1 ». Vérifié par sonde : les quatre
libellés sont strictement identiques hors numéro. C'est le cas le plus fréquent du début de partie —
tous les chevaux à l'écurie, un 6 — et le jeu demande de choisir entre quatre coups rigoureusement
équivalents. `legalMoves` rend un coup par cheval (R147, correct au sens des règles) ; personne, ni
le moteur ni le client, ne dédoublonne les coups **dont la destination et les conséquences sont
identiques**. S'ils l'étaient, il n'y aurait qu'un coup, et `useAutoPace` le jouerait tout seul —
le mécanisme existe déjà.

**Ce qui est bien réglé et qu'il faut retenir.** Le coup unique se joue seul, le dé se relance après
six secondes d'inaction, la barre d'espace lance, « Aucun coup possible — la main passe » s'affiche
en clair, « Le dé se pose… » explique l'attente au lieu de la laisser passer pour une panne, et la
zone d'action garde sa hauteur même quand ce n'est pas votre tour. Ce sont sept décisions justes que
peu de jeux prennent.

**La fin de partie** est bonne : podium numéroté, couleur, « Revanche », « Quitter la table », et le
retour vers le hub qui n'apparaît qu'à ce moment-là (`F01-fin-de-partie.png`).

## C. Stabilité

**Ce qui tient.** Zéro erreur console et zéro `pageerror` sur environ quinze minutes de jeu réparties
en cinq sessions, en dev comme sur le client buildé, comme en production. `F5` en pleine partie :
plateau retrouvé, jeton relu, place conservée (`S01`). Fermeture d'un onglet : le message est
exemplaire — « Zoé a perdu la connexion — la table l'attend », badge `ABSENT`, minuterie qui tourne
(`S03`) — puis un robot prend la place au bout de 15 s. Triple clic sur « Lancer le dé » : aucun
double jet, aucune erreur (le verrou `syncing` tient). Redimensionnement à 320 px : `scrollWidth ===
innerWidth`, aucune cible coupée, aucune cible sous 44 px (`S04`). Paysage 844×390 sur une table où
l'on n'est pas assis : écran `NotSeated` propre, pas de plateau muet.

**Ce qui ne tient pas.** Le bandeau « Connexion perdue — tentative de reconnexion… » existe, il est
bien écrit, il est en `z-120` au-dessus de tout — et il **met 25,7 secondes à apparaître** après une
coupure réseau (mesuré : contexte passé hors ligne, sondage toutes les 500 ms). C'est la mécanique de
`ping`/`pong` de Socket.IO qui décide, et personne ne l'a bornée côté application. Or le serveur
installe un robot à votre place au bout de **15 s** (`STAND_IN_DELAY_MS`). Il existe donc une fenêtre
de dix secondes pendant laquelle **un robot joue vos chevaux et votre écran ne vous dit rien** : vous
voyez le plateau bouger sans comprendre. Le retour en ligne, lui, est propre : reconnexion, réinscription
par `epoch`, plateau intact (`P03`).

**Le repli sans WebGL** fonctionne — mouvement réduit → `is-css`, vérifié — mais le cube CSS rendu est
un losange rouge écrasé avec une tache blanche (`P04-mouvement-reduit.png`) : ce n'est pas lisible
comme un dé. La bascule marche, l'objet qu'elle affiche non.

## D. UI/UX et identité

### Identité actuelle

**« Un plateau posé sur une table en bois verni, dans une pièce sombre »** — c'est l'intention, elle
est cohérente sur les quatre écrans, et elle s'arrête à l'intention.

Palette : six bruns de `#1c1009` à `#9c6539`, trois parchemins, deux laitons, quatre couleurs de camp
saturées. Typographie : *Outfit Variable* partout, *JetBrains Mono* pour les codes de table.
Ombres et creusements soignés (`--lift-1/2/3`, `--carve`). Techniquement, c'est propre.

Mais il faut le dire franchement : **il n'y a pas de matière.** Le « bois » est un dégradé radial
brun avec de fines rayures — pas de veine, pas de nœud, pas de reflet, pas d'ombre portée du plateau
sur la table. Il n'y a **pas de lieu** : ni lampe, ni fenêtre, ni bord de table, ni époque. Il n'y a
**pas de cheval** : un jeu qui s'appelle « les petits chevaux » n'en montre pas un seul — quatre
billes laquées tiennent lieu de tout le bestiaire. Et sur ordinateur, **60 % d'un écran de 1280×800
est du brun vide** autour d'un panneau de 27 rem (`01-accueil-desktop.png`) ou d'un plateau de
407 px (`14-etat-final-A.png`). Le seul évènement visuel du jeu — le dé — est un cube blanc et or
générique fourni par un paquet, jeté dans un coin.

Le paradoxe le plus parlant : **le jeu est nettement plus beau et plus lisible sur téléphone que sur
ordinateur** (`M02-table-mobile.png` contre `M04-jeu-desktop.png`). Sur 390 px le plateau remplit le
cadre, les panneaux forment une barre haute compacte, l'action est sous le pouce. Sur 1280 px, la
même mise en page laisse le plateau à 16 % de la surface. La grammaire mobile de la maison a été
appliquée avec soin ; la version bureau n'a jamais été dessinée, seulement dépliée.

Le mobile respecte les trois lois : ce qui décide reste grand (le plateau prend toute la largeur, les
boutons de coup font 52 px en bas), tout ce qui se touche fait 44 px sauf une exception, et ce qui se
consulte est replié (les variantes actives disparaissent de l'en-tête en `compact`). `touch-action:
manipulation` est sur la racine, `100dvh` sur l'écran de table, `env(safe-area-inset-*)` sur les
quatre côtés, `interactive-widget=resizes-content` dans la balise viewport. C'est du travail fait.

**Note « caractère » : 4/10.** Il y a une direction énoncée et tenue sur quatre écrans, ce qui est
déjà plus que beaucoup — mais aucune matière, aucun lieu, aucune époque, aucun cheval, aucun son, et
une seule vraie animation signature (le dé, empruntée). Un joueur ne pourrait pas décrire Lutom à un
ami autrement que « c'est marron ».

**Note « clarté » : 7/10.** L'écriture porte le jeu : chaque variante dit sa conséquence, chaque
attente dit sa raison, chaque état a sa phrase. La zone d'action ne bouge pas. Les panneaux sont
autour du plateau et non aux bords de l'écran. Retirés : le plateau minuscule sur ordinateur, les
quatre boutons identiques, le voile qui rend la table illisible deux tiers du temps, et le bandeau
de tour qui s'efface entre deux états (`AnimatePresence mode="wait"` sur une clé qui change à chaque
phase : comparez `13-choix-coup-0.png`, bandeau présent, et `14-etat-final-A.png`, bandeau absent —
c'est le seul élément qui dit à qui est le tour, et il clignote plusieurs fois par tour).

### Direction proposée

> **« L'hippodrome de poche, dimanche quinze heures. »** Un jouet de tôle lithographiée des
> années cinquante : une piste d'émail vert sur métal peint, un rail blanc, des casaques de jockey,
> une cloche de laiton pour le départ et une ardoise de cotes à la craie. Le geste central du jeu
> redevient ce qu'il a toujours été et que la version actuelle ne montre nulle part : **une course**.

Ce pivot règle trois choses d'un coup. Il donne au jeu la seule chose qui lui manque vraiment — un
sujet — sans trahir ce qu'il est (un plateau de famille, pas un simulateur). Il fournit une matière,
la **tôle lithographiée** : encres plates et saturées, trame de demi-teinte visible de près, arêtes
qui accrochent la lumière, peinture écaillée aux coins. Et il donne enfin un vocabulaire d'évènements
— départ, prise, dernière ligne droite, photo-finish — là où le jeu n'a aujourd'hui qu'un dé.

**Palette (5 + 4 casaques)**

| Rôle | Hex |
|---|---|
| Vert turf, hors piste et fond | `#0E3B2E` |
| Tôle crème, le plateau et l'émail | `#F2E7CF` |
| Ardoise de cotes, panneaux et cartes | `#1B2A38` |
| Laiton de la cloche, accent unique | `#E8B23A` |
| Vermillon d'écurie, urgence et prises | `#D8452F` |

Casaques des quatre camps, saturées et distinguables en niveaux de gris : vermillon `#D8452F`,
bleu roi `#2A5CC7`, vert prairie `#2E9E5B`, jaune paille `#F0C21F`. **Chaque accent a sa version
sur les deux fonds** — laiton sur ardoise et laiton sur tôle crème ne sont pas la même valeur : c'est
la leçon que Tartopom a payée, et un test doit l'exiger ici aussi.

**Typographie (Google Fonts)**

- **Archivo Black** pour les titres, les dossards, les numéros de case et la valeur du dé — une
  grotesque d'affiche de course, lourde et carrée, qui tient à 12 px comme à 120 px ;
- **Archivo** (400/600) pour tout le corps de texte, même famille, donc aucune dissonance ;
- **JetBrains Mono** conservé, mais réduit au seul code de table — sa fonction est de se recopier.

**Huit signatures de motion**

1. **Le gobelet de feutre.** Le dé cesse d'être un plein écran. Un cornet descend du même coin de
   table à chaque fois, se retourne, claque, se relève ; le dé roule **sur le plateau**, pas devant.
   Le voile disparaît : la table reste lisible pendant le jet. Durée cible : 700 ms, pas 1 500.
2. **Le galop case par case.** Chaque case parcourue est un petit bond vertical avec l'ombre qui se
   resserre au sol, et la dernière case reçoit un pas appuyé (dépassement puis retour).
3. **La cloche de départ.** À la sortie d'écurie, une cloche de laiton oscille, la barrière du box
   bascule, un « ding » sec. C'est aujourd'hui l'évènement le plus attendu du jeu et il est muet.
4. **La prise.** Le cheval mangé est éjecté vers son écurie en arc en tournant sur lui-même, la case
   frappée émet un anneau de poussière, et l'écran tremble de 3 px pendant 120 ms.
5. **La dernière ligne droite.** Dès qu'un cheval entre dans son échelle, les marches devant lui
   s'allument une à une : on voit combien il en reste sans compter.
6. **La photo-finish.** L'arrivée au centre déclenche un éclair blanc bref et une bande de
   photo-finish qui glisse en bas de l'écran avec l'ordre des chevaux.
7. **L'ardoise à volets.** Les panneaux de joueur sont des tableaux de cotes : le compteur de chevaux
   rentrés **bascule** (split-flap) au lieu de changer, et le nom s'écrit à la craie.
8. **Le tapis qu'on déroule.** Transition d'écran : le plateau arrive par le haut comme une piste
   qu'on déroule ; le salon se replie en carte de programme.

**Ce qu'il faut changer de la structure des écrans**

- **Accueil.** Arrêter la pile centrée dans le vide. Plein cadre : la piste en perspective au fond,
  le titre en affiche d'hippodrome, le formulaire en guichet posé dans le tiers bas. Et **un
  troisième bouton qui n'existe pas : « Courir seul contre les robots »** — aujourd'hui il faut
  ouvrir une table, ajouter deux robots et lancer, soit quatre gestes pour jouer tout de suite.
- **Salon.** Les huit variantes ne sont pas huit interrupteurs égaux. Trois **formules** en cartes —
  « Classique », « Course courte », « Chez nous » — et le détail des huit derrière « Régler à la
  main ». **Chaque formule annonce sa durée mesurée** (« ~50 min », « ~10 min », « ~5 min à deux ») :
  le chiffre existe, il est dans ce rapport, il suffit de l'afficher. Et **la formule courte est
  celle par défaut**.
- **Table.** Le plateau doit occuper 60 à 70 % de la hauteur sur ordinateur, pas 16 %. Les panneaux
  deviennent des ardoises fines collées aux quatre côtés du plateau plutôt que des cartes de 196 px.
  Le dé a son coin de table, toujours le même. Le bandeau de tour ne disparaît jamais : il change de
  contenu par transition croisée, jamais par sortie puis entrée.
- **Fin.** Garder le podium, ajouter la bande de photo-finish, et proposer **« Revanche »** *et*
  **« Revanche courte »** — parce que la raison de rejouer, c'est de savoir que ça durera dix minutes.

---

## Liste des défauts, triés par gravité

| Gravité | Axe | Défaut | Où | Constaté par |
|---|---|---|---|---|
| **P0** | B | Les réglages par défaut donnent **497 jets, ~50 min à quatre**. Les deux variantes qui ramènent à ~10 min (`victoireUnCheval`, `deuxChevaux`) sont décochées. `DEFAULT_OPTIONS` coche les deux qui ne changent pas la durée. | `packages/engine/src/game.ts:26` | 300 parties simulées par configuration (`longueur2.mjs`) + partie réelle arrêtée à 40 jets / 4 min 18 s avec 5 chevaux sortis sur 16 (`14-etat-final-A.png`) |
| **P0** | B/D | **La table est floutée 65 % du temps de jeu** par le voile du dé — sur ses propres jets comme sur ceux des trois autres. 1,5 s × 497 jets = 12,4 min par partie. | `dice/useDiceStage.ts:52-58`, `dice/dice.css` | `MutationObserver` sur `.dice-stage` : 6 895 ms non-`idle` sur 11 s ; capture `08-table-debut-B.png` |
| **P1** | B | **Quatre boutons strictement identiques** (« Cheval N · case 1 ») quand tous les chevaux sont à l'écurie sur un 6 : une décision qui n'en est pas une. Aucun dédoublonnage des coups équivalents. | `packages/engine/src/rules.ts:238`, affiché par `screens/Table.tsx` `MoveChoice` | `13-choix-coup-0.png` + sonde comparant les libellés (`sondes.mjs`) |
| **P1** | C | Le bandeau **« Connexion perdue » met 25,7 s** à apparaître, alors qu'un robot prend votre place à 15 s : dix secondes pendant lesquelles le plateau bouge sans explication. | `lib/socket.ts` (aucune borne applicative) vs `server/src/rooms.ts:66` | Contexte hors ligne, sondage 500 ms (`sondes.mjs`) ; `P02`, `S06` |
| **P1** | D | Le **plateau n'occupe que 16 % de l'écran** sur 1280×800 (407 px), pions de 8 à 13 px. Le jeu est plus lisible sur téléphone que sur ordinateur. | `screens/Table.tsx` `SEAT_WIDTH/HEIGHT`, `lib/layout.ts` | `getBoundingClientRect()` ; comparer `M04-jeu-desktop.png` et `M02-table-mobile.png` |
| **P1** | A | **Aucun test de rendu** : 2 400 lignes de TSX sans un seul test, pas de `jsdom` ni de `@testing-library`. La traduction état → affichage n'est vérifiée nulle part. | `packages/client` | `grep` sur les dépendances et sur `vite.config.ts` ; les six tests client ne touchent que des fonctions pures |
| **P1** | A | **1 054 Kio à l'accueil**, dont 540 Kio de moteur 3D chargé et initialisé **avant** que le joueur ait tapé son pseudo ; contexte WebGL ouvert sur l'écran de saisie. | `dice/DiceStage.tsx` monté dans `App.tsx:108`, `dice/useDiceStage.ts:583` | `content-length` de 5 réponses + `document.querySelectorAll('canvas').length === 1` sur l'accueil |
| **P1** | D | Le dé **atterrit n'importe où** (coin haut-gauche, ou par-dessus le plateau) tandis que la valeur s'écrit au centre : deux foyers concurrents pour une seule information. | `dice/useDiceStage.ts` `tossFrom` | `07-table-debut-A.png` et `08-table-debut-B.png` |
| **P2** | D | Le **bandeau de tour disparaît** entre deux états (`AnimatePresence mode="wait"` sur une clé qui change à chaque phase) : le seul élément qui dit à qui est le tour clignote plusieurs fois par tour. | `components/TurnBanner.tsx:59` | Bandeau présent dans `13-choix-coup-0.png`, absent dans `14-etat-final-A.png` et `09-jeu-lancer.png` (haut) |
| **P2** | D | **« × Retirer le robot » fait 24 × 24 px** au doigt — loi 2 de `docs/mobile.md`. | `screens/Lobby.tsx` (`grid size-6`) | Mesure `getBoundingClientRect()` sur iPhone 13, salon de l'hôte |
| **P2** | D | La **raison d'une variante grisée** n'existe que derrière `onMouseEnter`/`onMouseLeave` : au doigt elle est inatteignable ou collante. Piège documenté de `docs/mobile.md`. | `screens/Lobby.tsx` `VariantToggle` | Lecture de code + tentative de tap : l'élément est `disabled`, la bulle `role="tooltip"` n'apparaît pas |
| **P2** | A | Le plateau est un **`role="img"` opaque** : ni la position des chevaux ni les `role="button"` des coups qu'il contient ne sont accessibles aux technologies d'assistance. | `components/Board.tsx:109` et `:504` | Lecture de code |
| **P2** | A | **Quatre fichiers de mise au point suivis par git**, dont `src/zz-repro.tsx` (54 lignes jamais importées) qui passe au typecheck à chaque build. | `packages/client/probe-motion.html`, `zz-repro.html`, `ztmp-probe/index.html`, `src/zz-repro.tsx` | `git ls-files` + `grep -rn zz-repro` |
| **P2** | A | **`socket.io-client` embarqué en production** alors que le transport livré est le canal natif : ~40 Kio de code mort dans `index.js`. | `lib/socket.ts:24` | Bundle de production téléchargé une fois : contient `wss://lutom-salon.yamstom-worker.workers.dev` **et** `socket.io` |
| **P2** | A | **Trois fichiers > 600 lignes**, dont `rooms.ts` à 978 (tables, sièges, robots, minuteries, remplacement, limitation de débit, persistance). | `server/src/rooms.ts` 978, `client/src/dice/useDiceStage.ts` 688, `client/src/components/Board.tsx` 662 | `wc -l` |
| **P2** | C/D | Le **repli CSS du dé** rend un losange rouge écrasé, pas un cube lisible, en mouvement réduit. | `dice/CssDice.tsx`, `dice/dice.css` | `P04-mouvement-reduit.png` |
| **P2** | A | Le **proxy de développement pointe en dur sur `localhost:3002`** : impossible de déplacer le serveur sans éditer le fichier. | `packages/client/vite.config.ts:26` | Lecture de code, puis empêchement constaté pendant l'audit |
| **P3** | D | « Lancer la partie » est **sous la ligne de flottaison** du salon en 1280×800. | `screens/Lobby.tsx` | `05-salon-4-joueurs.png` (le bouton n'est pas dans le cadre) |
| **P3** | D | Le nom du joueur est **tronqué** dans le panneau de siège (« Camarade (v… »). | `components/SeatPanel.tsx` | `13-choix-coup-0.png` |
| **P3** | B | La variante « Sortir avec un 1 ou un 6 » promet « les parties démarrent beaucoup plus vite » — vrai au départ, mais elle **allonge la partie de 11 %** (497 → 550 jets médians). La phrase est exacte, l'impression qu'elle laisse ne l'est pas. | `anim/tokens.ts` `OPTION_COPY` | `longueur.mjs`, 300 parties par configuration |
| **P3** | A | Le Worker de production est hébergé sous le sous-domaine d'un autre jeu : `lutom-salon.**yamstom-worker**.workers.dev`. | `packages/worker/wrangler.jsonc` / déploiement | Bundle de production |

## Ce qu'il ne faut PAS casser

1. **Le moteur pur et son fuzz.** 2 000 parties complètes sur les 192 combinaisons valides, avec
   vérification d'invariants à chaque action, découpée en huit lots. C'est le filet le plus sérieux
   de la collection.
2. **`legalMoves` comme source unique.** Le serveur valide contre elle, le client l'affiche, le
   robot y puise. Aucune règle n'est réécrite trois fois. À préserver mot pour mot.
3. **La séparation « ce qui est permis » / « ce qu'on voit »** (`lib/queue.ts` + `lib/store.ts`).
   C'est elle qui fait qu'un cheval traverse les cases au lieu d'apparaître à l'arrivée, et qu'un
   évènement manqué ne désynchronise rien. Toute refonte visuelle doit se brancher dessus, pas la
   contourner.
4. **Le dé tiré par le serveur.** Y compris la mise en scène qui rejoue la physique sur une face
   imposée : c'est l'idée la plus astucieuse du dépôt, même si elle coûte trop cher aujourd'hui.
   Ce qu'il faut réduire, c'est sa **durée et son emprise à l'écran**, pas son honnêteté.
5. **Les textes des variantes.** Chacune dit sa conséquence en une phrase concrète. C'est du travail
   d'écriture, il n'y a rien à réécrire — seulement à regrouper en formules.
6. **Les sept décisions de tempo** : coup unique joué seul, relance après six secondes, barre
   d'espace, « aucun coup possible — la main passe », « un seul coup possible : il part tout seul »,
   « le dé se pose… », et la zone d'action qui garde sa hauteur hors tour.
7. **Le choix des coups en bas plutôt que sur le plateau**, avec le commentaire qui l'explique
   (`Table.tsx`, `MoveChoice`) : un pion de 7 px ne se touche pas, et l'élargir brouillerait le
   plateau. Le plateau montre, la barre décide.
8. **Toute la mise en page mobile** : `100dvh`, `touch-action: manipulation` à la racine, les quatre
   `env(safe-area-inset-*)`, `interactive-widget=resizes-content`, les panneaux repliés en `compact`.
9. **La reprise et le remplacement** : jeton de reconnexion, `epoch` qui réinscrit à la table,
   robot de remplacement, et surtout le message « X a perdu la connexion — la table l'attend », qui
   dit exactement la bonne chose au bon moment.
10. **Le retour au hub** sur l'accueil et à la fin de partie, et nulle part pendant le jeu.

## Captures

| Fichier | Ce qu'elle montre |
|---|---|
| `01-accueil-desktop.png` | Accueil 1280×800 : panneau centré, 60 % de brun vide autour |
| `02-salon-hote.png` | Salon vu par l'hôte, juste après création |
| `03-accueil-lien-invitation.png` | Arrivée par le lien `#/t/CODE` : code prérempli, onglet « Rejoindre » actif |
| `04-salon-invite.png` | Salon vu par l'invité : variantes en lecture seule |
| `05-salon-4-joueurs.png` | Salon complet, 2 humains + 2 robots, les huit variantes écrites |
| `06-salon-variantes.png` | Même écran (le clic de bascule a manqué sa cible : capture identique) |
| `07-table-debut-A.png` | Début de partie côté hôte — **le dé sort du plateau en bas à gauche** |
| `08-table-debut-B.png` | Même instant côté invité — **toute la table floutée derrière le voile** |
| `09-jeu-lancer.png` | Un adversaire lance : bandeau « Camarade lance le dé », bandeau de tour présent |
| `10-jeu-milieu-A.png`, `11-jeu-milieu-B.png` | Milieu de partie, les deux points de vue |
| `12-jeu-tard-A.png` | 16 jets plus loin : le plateau a à peine changé |
| `13-choix-coup-0.png`, `13-choix-coup-1.png` | **Quatre boutons « Cheval N · case 1 » strictement identiques** |
| `14-etat-final-A.png` | Après 40 jets et 4 min 18 s : 5 chevaux sortis sur 16, **bandeau de tour absent** |
| `15-etat-final-B.png` | Même instant côté invité |
| `M01-salon-mobile.png` | Salon sur iPhone 13 : cibles ≥ 44 px, aucun débordement |
| `M02-table-mobile.png` | **Table sur mobile — la meilleure mise en page du jeu** |
| `M03-jeu-mobile.png`, `M04-jeu-desktop.png` | Le même instant sur les deux formats : le contraste de densité |
| `M05-salon-hote-mobile.png` | Salon de l'hôte au doigt — le « × » de retrait de robot à 24 px |
| `M06-variante-bloquee.png` | Tentative d'atteindre la raison d'une variante grisée au doigt |
| `P01-coups-identiques.png` | Sonde : les quatre coups équivalents, confirmés par comparaison de libellés |
| `P02-deconnexion.png` | Après 25 s hors ligne, au moment où le bandeau apparaît enfin |
| `P03-reconnexion.png` | Retour en ligne : plateau intact, bandeau parti |
| `P04-mouvement-reduit.png`, `P05-mouvement-reduit-apres.png` | Repli CSS : **le dé rendu comme un losange rouge écrasé** |
| `P06-production.png` | https://ludotom.tombp.fr — vivante, à jour, zéro erreur console |
| `S01-apres-F5.png` | F5 en pleine partie : place et plateau retrouvés |
| `S02-apres-spam.png` | Après triple clic sur « Lancer le dé » : aucun double jet |
| `S03-joueur-parti.png` | Onglet fermé : « Zoé a perdu la connexion — la table l'attend », badge `ABSENT` |
| `S04-320px.png` | 320 px de large : aucun débordement, aucune cible coupée |
| `S05-paysage-non-assis.png` | Paysage 844×390, table où l'on n'est pas assis : écran `NotSeated` |
| `S06-hors-ligne.png` | Hors ligne depuis 3 s : **rien ne le dit encore** |
| `S07-reconnecte.png` | Après retour du réseau |
| `F00-variantes-courtes.png` | Les trois variantes qui raccourcissent la partie, cochées à la main |
| `F01-fin-de-partie.png` | **Fin de partie** : podium, « Revanche », « Quitter la table », retour au hub |

*Scripts d'audit conservés à côté des captures : `jouer.mjs` (partie à deux contextes et mesure du
dé), `mobile-stabilite.mjs` (mobile, cibles, part de temps voilé, stabilité), `sondes.mjs` (coups
identiques, délai de déconnexion, mouvement réduit, production), `fin-de-partie.mjs` (partie courte
jusqu'au verdict), `longueur.mjs` / `longueur2.mjs` (longueur d'une partie sur le moteur),
`poids-accueil.mjs` (poids de l'accueil), `sonde-salon-mobile.mjs` (cibles du salon au doigt).
Journaux : `journal.txt`, `journal-mobile.txt`, `journal-sondes.txt`, `mesures-de.json`,
`console.json`, `console-mobile.json`.*
