# LUTOM — Règles de référence

Document normatif. Le moteur (`@lutom/engine`) implémente ce document, rien de
plus, rien de moins. Chaque règle porte un identifiant stable `Rn` que les tests
citent nommément (`test('R42 — ...')`). Une règle n'est jamais renumérotée ; si
elle disparaît, son numéro reste vacant.

Convention de lecture : « cheval » = pion, « joueur » = un `seat`, « adverse » =
cheval appartenant à un autre seat. Toute position est exprimée dans le repère
propre à la couleur du cheval, sauf mention explicite de `boardIndex`. Les
références `Dn` renvoient à `DECISIONS.md`.

---

## 1. Constantes et géométrie

**R1.** Le circuit commun compte 56 cases, indexées 0..55, parcourues dans le
sens horaire. Il n'y a pas d'autre circuit.

**R2.** Le circuit se divise en 4 quarts de 14 cases. Les quadrants sont
numérotés : rouge = 0, bleu = 1, vert = 2, jaune = 3.

**R3.** La case de sortie du quadrant `q` est la case `14 * q` du circuit :
rouge 0, bleu 14, vert 28, jaune 42.

**R4.** Chaque couleur possède une échelle privée de 6 marches, atteinte après
avoir parcouru les 56 cases du circuit.

**R5.** Chaque couleur possède un centre (l'arrivée), unique case au sommet de
son échelle.

**R6.** Chaque couleur possède une écurie de 4 places, hors circuit.

**R7.** La position d'un cheval est **un seul entier**, exprimé dans le repère de
sa couleur :

| valeur | signification |
|---|---|
| `-1` | écurie |
| `0` | sa case de sortie |
| `1..55` | reste du circuit |
| `56..61` | marches 1 à 6 de l'échelle |
| `62` | centre, arrivée (`HOME = 62`) |

**R8.** La projection sur le plateau physique n'est définie que pour
`0 <= p <= 55` :
`boardIndex(seat, p) = (14 * QUADRANT[seat] + p) % 56`.
Pour `p = -1` ou `p >= 56`, `boardIndex` n'est pas défini et ne doit jamais être
calculé.

**R9.** Deux chevaux se rencontrent si et seulement si :
- ils sont tous deux sur le circuit (`0 <= p <= 55`) et ont le même
  `boardIndex` ; **ou**
- ils sont de la même couleur et ont la même position dans l'échelle
  (`56 <= p <= 61`).

**R10.** L'échelle et le centre d'une couleur sont inaccessibles aux autres
couleurs. Aucun cheval n'entre dans l'échelle d'une autre couleur, ne la
traverse, ni n'y agit.

**R11.** Le centre accepte plusieurs chevaux de la même couleur. Il n'est jamais
bloquant, ni comme case d'arrivée, ni comme case traversée.

**R12.** `seat` (0..n-1) est l'ordre de jeu ; `quadrant` est la géométrie. Ce
sont deux notions distinctes. La table `QUADRANT`, indexée par seat, est
construite une fois au démarrage de la partie et ne change plus.

**R13.** Attribution des quadrants selon le nombre de joueurs :

| joueurs | `QUADRANT` |
|---|---|
| 2 | `[0, 2]` (quadrants opposés) |
| 3 | `[0, 1, 2]` |
| 4 | `[0, 1, 2, 3]` |

*Équité à trois (mesure du 13 nov. 2026, 20 000 parties de robots par ligne,
`_suivi/scripts-audit/lutom/equite-sieges.mts`).* Le quadrant vide (jaune) est
**derrière** le siège 0 (rouge) et **devant** le siège 2 (vert). Rouge sort
sans personne dans son dos ; vert a un quart de circuit sans case de sortie
adverse devant lui. Le gagnant de l'écart dépend donc de la formule : en partie
classique, rouge 37,0 % contre vert 29,9 % (personne pour le manger au départ) ;
en course au premier cheval, vert 35,4 % contre rouge 32,2 % (la voie libre
devant lui). C'est la géométrie d'un plateau à quatre places joué à trois, la
même qu'autour d'une vraie table, pas un défaut du moteur : à deux et à quatre,
les sièges sont à 50/50 et 25/25 à un point près, et le premier à jouer
(tiré au sort, R18) garde 1 à 2,5 points d'avance, comme partout. Remède
possible, s'il le faut : tirer au sort une rotation de `[0, 1, 2]` au départ.
Il changerait la couleur de chacun par rapport au salon : c'est une décision de
produit, pas une règle (voir le rapport `lutom-corr-moteur`).

**R14.** Une partie compte 2, 3 ou 4 joueurs. Toute autre valeur est refusée à la
création.

---

## 2. Mise en place

**R15.** Chaque joueur dispose de 4 chevaux, ou 2 avec la variante `deuxChevaux`
(R136). Le nombre est identique pour tous les joueurs.

**R16.** Les chevaux d'un joueur sont indexés `0..pawnsPerPlayer-1`. Cet index
est celui utilisé par l'action `move`.

**R17.** À l'initialisation, tous les chevaux sont à l'écurie (position `-1`).

**R18.** Le premier joueur est tiré au sort par le serveur au moment de la
création de la partie, via le `Rng` injecté. Il est inscrit dans l'état initial.

**R19.** Il n'y a pas de lancer d'ouverture, ni de départage au dé. Aucun
événement n'est émis pour la désignation du premier joueur.

**R20.** L'ordre du tour est cyclique croissant sur les seats :
`0 → 1 → ... → n-1 → 0`.

---

## 3. Structure du tour

**R21.** Un tour se compose de deux actions distinctes et successives :
`{ type: 'roll' }` puis `{ type: 'move'; pawn }`.

**R22.** L'état porte une phase explicite : `await-roll` (le joueur courant doit
lancer) ou `await-move` (le joueur courant doit déplacer). Toute action reçue
hors de sa phase lève `IllegalActionError`.

**R23.** Toute action émise par un seat autre que le seat courant lève
`IllegalActionError`.

**R24.** Toute action reçue alors que la partie est terminée lève
`IllegalActionError`.

**R25.** Le dé est tiré par le moteur via le `Rng` injecté, jamais par le
client. Il vaut 1..6, uniformément.

**R26.** `applyAction('roll')` émet `dice-rolled { seat, value, rerollIndex }`.

**R27.** `rerollIndex` est le rang, à partir de 0, du lancer dans la série de
lancers consécutifs du seat courant depuis qu'il a pris la main. Il compte tous
les lancers émis, y compris les tentatives de `troisEssais` (R110) et les
relances sur 6 (R80). Il est remis à 0 à chaque changement de joueur.

**R28.** `rerollIndex` est distinct du compteur de 6 consécutifs (`sixStreak`,
R83). Les deux vivent en parallèle dans l'état.

**R29.** Un tour déplace **un seul** cheval. Le joueur choisit librement lequel
parmi les coups légaux, sauf contrainte de barrage (R122).

**R30.** L'action `move` ne porte que l'index du cheval. Le moteur déduit la
nature du coup (sortie ou avance) de la position courante de ce cheval : un
cheval à `-1` sort, un cheval sur le plateau avance. Il n'y a jamais
d'ambiguïté.

**R31.** Le déplacement se fait du nombre exact indiqué par le dé. Il n'est
jamais possible d'avancer d'un autre nombre, ni de renoncer à jouer quand un
coup légal existe.

**R32.** `move` avec un `pawn` absent de `legalMoves` lève
`IllegalActionError`. Cela couvre un index hors bornes, un cheval déjà au centre,
un cheval bloqué, et un cheval non concerné par une contrainte de barrage.

---

## 4. Sortie d'écurie

**R33.** Un cheval sort de l'écurie uniquement sur un dé appartenant à
`SORTIE_VALUES`. Par défaut `SORTIE_VALUES = [6]` (voir `sortie1ou6`, R114).

**R34.** Le cheval qui sort est posé sur la position `0` de sa couleur,
c'est-à-dire `boardIndex(seat, 0) = 14 * QUADRANT[seat]`. La sortie ne consomme
pas de déplacement supplémentaire : sortir sur un 6 ne fait pas avancer de 6.

**R35.** La sortie est impossible si la position `0` porte déjà un cheval de la
même couleur. Cette interdiction est inconditionnelle, y compris avec la variante
`barrage` : un barrage ne se forme jamais par une sortie (D7).

**R36.** Si la position `0` porte un cheval adverse, la sortie le capture selon
les règles de capture (R56 et suivantes).

**R37.** La sortie émet `pawn-out { seat, pawn }`, suivi le cas échéant de
`pawn-captured`. Elle n'émet pas `pawn-moved`.

**R38.** Sortir n'est jamais obligatoire quand un autre coup légal existe (D14).
Le joueur peut préférer avancer un cheval déjà en piste.

**R39.** Un joueur sans cheval à l'écurie n'a aucun coup de sortie : la règle est
sans objet pour lui.

---

## 5. Déplacement

**R40.** Pour un cheval en position `p` (`0 <= p <= 61`) et un dé `d`, la
position visée est `t = p + d`.

**R41.** Le trajet est la suite des positions `p+1, p+2, ..., t`, dans le repère
de la couleur. Les positions `56..61` du trajet sont dans l'échelle de la
couleur, la position `62` est son centre.

**R42.** Le passage du circuit à l'échelle est automatique : après la position
`55`, le cheval entre en `56`. Il n'y a ni condition, ni jet particulier pour
bifurquer.

**R43.** Un cheval en échelle ou au centre ne revient jamais sur le circuit. Le
seul mouvement rétrograde possible est le rebond (R103), qui reste dans
l'échelle.

**R44.** Par défaut, le saut est autorisé : les cases traversées ne sont pas
vérifiées, seule la case d'arrivée compte (voir `aucunSaut`, R126, et le barrage,
R121).

**R45.** Un cheval au centre (`62`) est immobilisé définitivement. Il n'apparaît
jamais dans `legalMoves`.

**R46.** Un cheval à l'écurie n'apparaît dans `legalMoves` que si le dé permet
une sortie légale (R33, R35).

**R47.** Le déplacement émet `pawn-moved { seat, pawn, from, to, path }`.

**R48.** `path` contient la suite complète des positions traversées, dans
l'ordre, **case d'arrivée incluse et case de départ exclue**. C'est ce champ qui
pilote l'animation case par case côté client. Il est obligatoire et jamais vide.

**R49.** Pour un déplacement simple, `path = [p+1, ..., t]` et
`to = t = path[path.length - 1]`.

**R50.** Pour un déplacement avec rebond, `path` contient la montée jusqu'à `62`
puis la descente jusqu'à la case finale (R105).

**R51.** Pour une sortie, aucun `pawn-moved` n'est émis ; `pawn-out` suffit et la
position finale est implicitement `0`.

---

## 6. Occupation et capture

**R52.** Règle « une case, un cheval » : un déplacement qui se termine sur une
case portant déjà un cheval de sa propre couleur est **illégal**. Il n'y a pas de
repli « on s'arrête juste derrière ».

**R53.** R52 s'applique aussi dans l'échelle : deux chevaux de la même couleur ne
peuvent pas occuper la même marche.

**R54.** R52 ne s'applique pas au centre : plusieurs chevaux de la même couleur y
coexistent (R11).

**R55.** La variante `barrage` (R119) est la seule exception à R52 sur le
circuit.

**R56.** Prise à l'arrêt exact : un cheval qui termine son déplacement sur une
case du circuit occupée par un cheval adverse le capture. Le cheval capturé
retourne à l'écurie (position `-1`).

**R57.** La capture émet `pawn-captured { seat, pawn, by }`, où `seat` et `pawn`
désignent la **victime** et `by` le seat du **captureur**.

**R58.** La capture n'ouvre droit à rien : ni relance, ni déplacement
supplémentaire, ni bonus d'aucune sorte.

**R59.** La capture n'est jamais optionnelle : si le coup est joué, la capture a
lieu.

**R60.** Aucune capture n'est possible dans une échelle ni au centre : ces cases
sont réservées à leur couleur (R10), aucun adverse ne peut s'y trouver.

**R61.** Sans la variante `barrage`, une case du circuit porte au plus un cheval,
donc une capture concerne exactement un cheval adverse. Avec `barrage`, une case
portant deux chevaux adverses est de toute façon incapturable (R121).

**R62.** Le rebond ne capture jamais (R106).

**R63.** La sortie d'écurie capture (R36) : c'est un arrêt exact sur la case de
sortie.

---

## 7. Échelle, centre et arrivée

**R64.** L'entrée en échelle ne demande aucune condition : elle découle
mécaniquement de `p + d > 55`.

**R65.** L'arrivée au centre se fait au compte exact : le cheval entre au centre
si et seulement si `p + d == 62`.

**R66.** Si `p + d > 62`, le coup est illégal pour ce cheval, qui n'apparaît pas
dans `legalMoves` (voir `rebond`, R103, qui change ce point).

**R67.** Si R66 et les autres règles ne laissent aucun coup légal, la main passe
(R90).

**R68.** L'arrivée au centre émet `pawn-home { seat, pawn }`, après le
`pawn-moved` correspondant.

**R69.** Un cheval au centre ne peut plus être capturé, déplacé, ni choisi (R45).

**R70.** Les marches de l'échelle sont soumises à R52 et R53 : une marche occupée
par un cheval de la couleur bloque l'arrivée sur cette marche.

**R71.** Le blocage s'apprécie coup par coup. Il n'existe pas d'état « cheval
bloqué » persistant dans l'état de la partie.

---

## 8. Relance sur 6 et règle des trois 6

**R80.** Un 6 fait rejouer : après avoir résolu son coup, le joueur relance et
rejoue. Cela vaut que le 6 ait servi à sortir un cheval ou à en avancer un.

**R81.** La relance est signalée par `extra-turn { seat }`, émis en fin de
résolution de `move`. L'état repasse en phase `await-roll` avec le même seat
courant.

**R82.** Aucun `extra-turn` n'est émis si la partie se termine sur ce coup
(R95), ni sur un 3e 6 (R86), ni sur une sortie au 1 avec `sortie1ou6` (R115).

**R83.** L'état porte `sixStreak`, compteur des 6 consécutifs obtenus par le seat
courant. Il est incrémenté à chaque `dice-rolled` de valeur 6 et remis à 0 à
chaque changement de joueur, quel qu'en soit le motif.

**R84.** Un dé différent de 6 remet `sixStreak` à 0. Ce cas n'est atteignable
qu'avec `troisEssais` (R110) : sinon, un non-6 termine le tour et R83 s'applique
déjà.

**R85.** **Trois 6 consécutifs : règle de base, pas une option.** Elle est
toujours active, quelles que soient les variantes retenues. C'est la borne dure
de la boucle de relance.

**R86.** Au 3e 6 (`sixStreak == 3`), le tour est **annulé dès le dé** : aucun
cheval ne bouge, il n'y a ni capture ni arrivée, pas de relance, et la main
passe. Le joueur n'a pas de cheval à choisir — un choix dont le résultat serait
de toute façon effacé n'est pas un choix. *(Amendé en novembre 2026 : le coup
était auparavant joué puis annulé, ce qui faisait choisir un cheval pour rien
et coûtait environ 2 s ; audit des règles, constat 4.)*

**R87.** Concrètement, sur le 3e 6, `applyAction('roll')` :
- émet `dice-rolled` (valeur 6), puis `turn-cancelled { seat, reason:
  'three-sixes' }`, puis `turn-passed { seat, reason: 'no-move' }` ;
- n'émet **aucun** événement `pawn-*` et ne passe jamais par la phase
  `await-move` ;
- retourne un état dont les positions de tous les chevaux sont inchangées et
  dont seuls le seat courant, la phase, `die`, `sixStreak` et `rerollIndex` ont
  bougé.

Une partie enregistrée par un serveur antérieur peut se trouver en
`await-move` avec `sixStreak == 3` : `applyAction('move')` y vérifie encore la
légalité du coup, puis émet `turn-cancelled` et `turn-passed` sans rien
déplacer.

**R88.** Le 3e 6 annule le tour **qu'il ouvre ou non un coup légal** : la
séquence est toujours `dice-rolled`, `turn-cancelled`, `turn-passed`. Le
message est le même pour tous (« Troisième 6 : tour annulé »), sans distinguer
un cas que le joueur ne voit pas.

**R89.** `sixStreak` est propre au seat courant et n'est jamais reporté d'un tour
à l'autre : à la prise de main d'un nouveau seat, il vaut 0.

---

## 9. Aucun coup légal, passage de main, timeout

**R90.** Si `legalMoves(state, seat, die)` est vide après un lancer, la main
passe immédiatement.

**R91.** C'est `applyAction('roll')` qui traite ce cas de bout en bout : il émet
`dice-rolled`, puis `turn-passed { seat, reason: 'no-move' }`, et retourne un
état dont le seat courant est le suivant et la phase `await-roll`. Le client n'a
aucune décision à prendre et n'envoie jamais d'action « passer ».

**R92.** R90 s'applique aussi quand le dé vaut 6 : un 6 sans coup légal ne donne
pas de relance, il fait passer la main.

**R93.** Il n'existe pas d'action `pass` dans le type `Action`. Le passage de
main n'est jamais à l'initiative du client.

**R94.** Le dépassement de temps est traité par le serveur, hors du type
`Action`, via un point d'entrée dédié du moteur
`timeoutTurn(state, seat, rng) -> { state, events }`. Il **joue le coup à la
place du joueur** : le dé d'abord s'il n'était pas lancé, puis le coup que
choisirait le robot, sans écart (`chooseMove(view)` sans aléa). Les événements
sont ceux d'un `roll` puis d'un `move` ordinaires : un 6 joué d'office fait
rejouer, un dé sans coup passe la main (`turn-passed { reason: 'no-move' }`). Il
lève `IllegalActionError` si `seat` n'est pas le seat courant. Le serveur laisse
20 s par décision. *(Amendé en novembre 2026 : le timeout passait la main avec
`turn-passed { reason: 'timeout' }`, ce qui faisait perdre un 6 ; cette raison
reste dans le type pour les clients, mais le moteur ne l'émet plus en pratique.
Audit des règles, constat 7.)*

---

## 10. Fin de partie

**R95.** Un joueur gagne dès que **tous** ses chevaux sont au centre (voir
`victoireUnCheval`, R137). **Par défaut, `victoireUnCheval` est actif : le
premier cheval rentré gagne.** R95 décrit la formule « Classique ».

**R96.** La condition de victoire est évaluée immédiatement après la résolution
du coup, avant toute relance.

**R97.** La partie s'arrête au premier gagnant. Elle n'est pas poursuivie pour
départager les autres joueurs.

**R98.** La fin émet `game-end { winner, order }`. `order` est l'ordre d'arrivée
partiel : la liste de tous les seats, gagnant en tête, puis les autres triés par
nombre décroissant de chevaux au centre, puis par somme décroissante des
positions, puis par seat croissant. Ce classement est purement informatif.

**R99.** Après `game-end`, l'état est marqué terminé et toute action ultérieure
lève `IllegalActionError` (R24).

**R100.** `game-end` est toujours le dernier événement du lot retourné.

---

## 11. Variantes

Neuf variantes, et rien d'autre. Toute autre option est hors périmètre.

| id | libellé UI | défaut | règles |
|---|---|---|---|
| `rebond` | Rebond à l'arrivée | ON | R103–R109 |
| `troisEssais` | Trois lancers si tout est à l'écurie | ON | R110–R113 |
| `sortie1ou6` | Sortir avec un 1 ou un 6 | OFF | R114–R118 |
| `barrage` | Barrage : 2 chevaux forment un mur | OFF | R119–R125 |
| `aucunSaut` | Interdit de sauter par-dessus un cheval | OFF | R126–R131 |
| `sortieProtegee` | Case de sortie protégée | OFF | R132–R135 |
| `deuxChevaux` | Partie courte : 2 chevaux | OFF | R136 |
| `victoireUnCheval` | Victoire au premier cheval rentré | ON | R137 |
| `escalierAuChiffre` | Escalier au chiffre | OFF | R138 bis |

**R101.** Les options sont fixées à la création de la partie et ne changent pas
en cours de partie.

**R102.** `sanitizeOptions(raw)` normalise les options côté serveur : clés
inconnues ignorées, clés manquantes remplacées par leur défaut, valeurs non
booléennes refusées. Le serveur n'utilise jamais les options brutes du client.

### 11.1 `rebond` — Rebond à l'arrivée (ON par défaut)

**R103.** Avec `rebond`, `p + d > 62` n'est plus injouable : le cheval avance
jusqu'au centre puis recule du surplus, y compris dans l'échelle.

**R104.** `overshoot = p + d - 62` et la position finale vaut
`62 - overshoot`, soit `124 - p - d`.

**R105.** `path` contient la montée `p+1 .. 62` puis la descente
`61, 60, ..., 124-p-d`. Le centre `62` figure une seule fois dans `path`.

**R106.** Le recul **ne capture pas**. Si la case d'atterrissage est occupée par
qui que ce soit, le coup est **illégal** et le cheval n'apparaît pas dans
`legalMoves`.

**R107.** Le dé valant au plus 6, la case d'atterrissage d'un rebond est toujours
comprise entre 57 et 61, donc toujours dans l'échelle de la couleur. Le seul
occupant possible est un cheval de la même couleur ; R106 se réduit en pratique à
un blocage par un allié. Un rebond ne ramène jamais un cheval sur le circuit.

**R108.** Le rebond émet `pawn-moved` (avec le `path` complet de R105) puis
`pawn-bounced { seat, pawn, overshoot }`.

**R109.** Option OFF, R66 s'applique : le cheval est simplement injouable ce
tour-là.

### 11.2 `troisEssais` — Trois lancers si tout est à l'écurie (ON par défaut)

**R110.** Si, au moment de lancer, le joueur n'a aucun cheval en piste, il a
droit à trois lancers et s'arrête au premier 6.

**R111.** Les trois tentatives sont résolues **à l'intérieur d'un seul**
`applyAction('roll')` : le moteur émet un `dice-rolled` par tentative, avec
`rerollIndex` croissant, s'arrête dès le premier 6 et laisse l'état en
`await-move`. Si les trois tentatives échouent, il émet
`turn-passed { reason: 'no-move' }` et fait passer la main. Le client n'envoie
qu'une seule action `roll`.

**R112.** « Aucun cheval en piste » signifie : aucun cheval en position `0..61`.
Les chevaux au centre ne comptent pas comme en piste. Si un cheval est en piste,
`troisEssais` est sans objet et le tour se déroule normalement.

**R113.** Le 6 retenu est joué normalement, avec sa relance habituelle (R80), et
alimente `sixStreak` comme n'importe quel 6 (R83). Les tentatives non retenues
n'affectent pas `sixStreak` (R84).

### 11.3 `sortie1ou6` — Sortir avec un 1 ou un 6 (OFF par défaut)

**R114.** Avec `sortie1ou6`, `SORTIE_VALUES = [1, 6]`.

**R115.** Sur un 1, la sortie pose le cheval sur la position `0`, sans aucun
déplacement et **sans relance** : aucun `extra-turn` n'est émis, la main passe
après le coup.

**R116.** Sur un 1, si le joueur a des chevaux en piste, il choisit librement
entre sortir un cheval et avancer d'une case un cheval en piste. Les deux
familles de coups figurent dans `legalMoves`.

**R117.** Un 1 n'incrémente jamais `sixStreak`.

**R118.** R35 (case de sortie occupée par un allié) et R36 (capture à la sortie)
s'appliquent à l'identique pour une sortie au 1. `troisEssais` (R110) retient
alors le premier dé valant 1 ou 6.

### 11.4 `barrage` — Barrage : 2 chevaux forment un mur (OFF par défaut)

**R119.** Avec `barrage`, deux chevaux d'une même couleur peuvent partager une
case **du circuit** (`0..55`). Cette paire est un barrage.

**R120.** Un barrage compte exactement deux chevaux : un troisième cheval de la
même couleur ne peut pas s'y arrêter, le coup est illégal.

**R121.** Une case portant un barrage est infranchissable et incapturable pour
les adversaires : aucun cheval adverse ne peut s'y arrêter ni la traverser,
quelle que soit la valeur du dé, et même si `aucunSaut` est OFF. Le barrage est
la seule exception à R44.

**R122.** Sur un 6, si le joueur possède au moins un barrage, il **doit**
déplacer un des chevaux d'un de ses barrages, dès lors qu'au moins un tel coup
est légal. Dans ce cas, `legalMoves` ne contient que ces coups. Si aucun cheval
de barrage ne peut jouer, `legalMoves` est calculé normalement.

**R123.** Le barrage ne se forme ni dans l'échelle ni au centre : R53 et R11
restent inchangés.

**R124.** Le barrage ne se forme jamais par une sortie d'écurie (R35, D7).

**R125.** Le barrage ne gêne jamais les chevaux de sa propre couleur : ils
restent soumis à R52 et R120, et peuvent traverser librement leur propre barrage.

### 11.5 `aucunSaut` — Interdit de sauter par-dessus un cheval (OFF par défaut)

**R126.** Avec `aucunSaut`, toutes les cases traversées sont vérifiées, alliées
comme adverses. Si une case strictement comprise entre le départ et l'arrivée
porte un cheval quelconque, le coup est illégal.

**R127.** Les cases traversées sont celles de `path`, case d'arrivée exclue. La
case d'arrivée reste régie par R52 et R56.

**R128.** Le centre (`62`) ne bloque jamais un trajet, même avec `aucunSaut`
(R11). Un rebond n'est donc jamais empêché par un allié déjà rentré.

**R129.** Les marches d'échelle traversées sont vérifiées comme les cases du
circuit ; seuls des chevaux de la même couleur peuvent s'y trouver.

**R130.** Une sortie d'écurie ne traverse aucune case : `aucunSaut` ne l'affecte
pas.

**R131.** `aucunSaut` et `barrage` sont incompatibles (R138).

### 11.6 `sortieProtegee` — Case de sortie protégée (OFF par défaut)

**R132.** Avec `sortieProtegee`, la case de sortie de chaque couleur **en jeu**
est un refuge pour cette couleur. Les quadrants sans joueur (parties à 2 ou 3
joueurs) n'ont pas de case protégée (D9).

**R133.** Sur une case protégée, un cheval d'une autre couleur ne peut ni
capturer, ni s'arrêter. L'interdiction de s'arrêter vaut même si la case est vide
(D8).

**R134.** Un cheval adverse peut traverser une case protégée, sauf si `aucunSaut`
est actif et que la case est occupée (R126).

**R135.** La protection ne concerne pas le propriétaire de la case : ses propres
chevaux y restent soumis à R35 et R52.

### 11.7 `deuxChevaux` — Partie courte : 2 chevaux (OFF par défaut)

**R136.** Avec `deuxChevaux`, `pawnsPerPlayer = 2` et les seuls index de chevaux
valides sont `0` et `1`. Sinon `pawnsPerPlayer = 4`.

### 11.8 `victoireUnCheval` — Victoire au premier cheval rentré (ON par défaut)

*ON par défaut depuis la refonte de septembre 2026 (`docs/refonte/decisions.md`,
ligne « `victoireUnCheval: true` par défaut ») : rentrer les quatre chevaux à
quatre joueurs prend une médiane de 37 min ; le premier cheval rentré ramène la
partie à 4 à 8 min. La formule « Classique » du salon le désactive.*

**R137.** Avec `victoireUnCheval`, la condition de victoire de R95 devient : un
seul cheval au centre suffit. `game-end` est alors émis dans le même lot que le
premier `pawn-home` du gagnant.

### 11.8 bis `escalierAuChiffre` — Escalier au chiffre (OFF par défaut)

*Ajoutée en novembre 2026. C'est la règle que reconnaissent la plupart des
familles françaises ; D22 l'écartait des défauts parce qu'elle allonge
nettement la fin de partie. Décision de Tom (13 nov. 2026) : elle reste OFF dans
`DEFAULT_OPTIONS` (« Course courte ») et dans « Chez nous », mais elle est
**active dans la formule « Classique »** du salon, et réglable à la main à
chaque table.*

**R138 bis.** Avec `escalierAuChiffre` :
- sur le circuit, un cheval doit s'arrêter **pile** au pied de son échelle (la
  case 55 de sa couleur) ; un dé qui l'emmènerait au-delà ne le fait pas bouger
  (le coup est injouable pour ce cheval, R90 s'applique s'il n'y en a aucun
  autre) ;
- du pied, il monte **une marche à la fois**, avec le chiffre de la marche
  visée : 1 pour la marche 1, 2 pour la marche 2… 6 pour la marche 6 ; puis
  un 6 pour entrer au centre ;
- le trajet d'une montée est d'une case (`path = [to]`) ; une marche occupée
  par un allié bloque (R53) ; on ne mange jamais dans l'échelle (R60), mais on
  mange toujours en tombant pile sur le pied de l'échelle, qui est sur le
  circuit ;
- `rebond` n'a plus d'objet : aucun dé ne dépasse le centre ;
- un 6 joué fait rejouer comme partout (R80), sauf victoire.

Durée de la formule « Classique » (quatre chevaux + escalier au chiffre),
médianes à 2 / 3 / 4 joueurs humains : **20,5 / 41,5 / 71,3 min** (avec des
robots : 18 / 35 / 58 min), contre 14,5 / 24,8 / 37,4 min à l'addition
(`_suivi/scripts-audit/lutom-corr/duree-apres.mts`, 500 parties par case). Le
test `escalier.test.ts` vérifie que la partie compte plus de jets qu'à
l'addition et qu'elle finit toujours.

### 11.9 Compatibilité

**R138.** Incompatibilité unique : `barrage` et `aucunSaut` s'excluent.
`sanitizeOptions` refuse la combinaison côté serveur même si le client est
trafiqué : la création de la partie échoue avec une erreur explicite. Toutes les
autres combinaisons sont valides et doivent fonctionner.

---

## 12. Événements

**R139.** Types de domaine imposés :

```ts
type Action =
  | { type: 'roll' }
  | { type: 'move'; pawn: number }        // index du cheval, 0..pawnsPerPlayer-1

type GameEvent =
  | { type: 'dice-rolled'; seat: number; value: number; rerollIndex: number }
  | { type: 'pawn-out'; seat: number; pawn: number }
  | { type: 'pawn-moved'; seat: number; pawn: number; from: number; to: number; path: number[] }
  | { type: 'pawn-bounced'; seat: number; pawn: number; overshoot: number }
  | { type: 'pawn-captured'; seat: number; pawn: number; by: number }
  | { type: 'pawn-home'; seat: number; pawn: number }
  | { type: 'extra-turn'; seat: number }
  | { type: 'turn-cancelled'; seat: number; reason: 'three-sixes' }
  | { type: 'turn-passed'; seat: number; reason: 'no-move' | 'timeout' }
  | { type: 'game-end'; winner: number; order: number[] }
```

**R140.** Les événements sont ordonnés et rejouables : appliquer le lot
d'événements à l'état d'entrée doit produire l'état de sortie.

**R141.** Ordre imposé des événements d'un `applyAction('move')` :
1. `pawn-out` ou `pawn-moved` ;
2. `pawn-bounced` (si rebond) ;
3. `pawn-captured` (si capture) ;
4. `pawn-home` (si arrivée) ;
5. `extra-turn` ou `game-end` — jamais les deux.

(Le 3e 6 ne passe plus par `move` : voir R87 et R142.)

**R142.** Ordre imposé des événements d'un `applyAction('roll')` :
1. un ou plusieurs `dice-rolled` — plusieurs uniquement avec `troisEssais`
   (R111) ;
2. au 3e 6 (R86-R88), `turn-cancelled` puis `turn-passed` ;
3. sinon `turn-passed` si aucun coup légal, sinon rien : l'état passe en
   `await-move`.

**R143.** Un tour ordinaire non suivi de relance ne produit **pas** de
`turn-passed` : le passage de main est implicite dans l'état retourné.
`turn-passed` n'est émis que pour `no-move` et `timeout`.

---

## 13. Contrat du moteur

**R144.** `applyAction(state, action, rng) -> { state, events }` est
**immuable** : l'état reçu n'est jamais muté, ni en surface ni en profondeur. La
fonction retourne un nouvel état.

**R145.** Toute action invalide lève `IllegalActionError`, sans produire ni état
ni événement.

**R146.** `legalMoves(state, seat, die)` est **la source de vérité unique** des
coups jouables. Elle est consommée telle quelle par le client, le bot et
l'autoplay. Aucun de ces consommateurs ne réimplémente la règle.

**R147.** `legalMoves` retourne une liste de coups décrits :

```ts
type LegalMove = {
  pawn: number
  kind: 'out' | 'move'
  from: number
  to: number
  path: number[]                              // [0] pour kind 'out'
  bounced: boolean
  captures: { seat: number; pawn: number } | null
}
```

Un cheval apparaît au plus une fois : un cheval et un dé déterminent une seule
destination.

**R148.** `legalMoves` est pure et déterministe : elle ne consomme pas le `Rng`.

**R149.** `viewFor(state, seat) -> GameView` n'expose jamais d'information
cachée. Le dé n'apparaît qu'une fois lancé, jamais à l'avance ; aucune valeur
future du `Rng` n'est exposée.

**R150.** `GameView` expose au minimum : le seat du destinataire, la table
`QUADRANT`, les positions de tous les chevaux (information publique), le seat
courant, la phase, le dé courant (`null` en `await-roll`), `sixStreak`,
`rerollIndex`, les options normalisées, l'état de fin, et `legalMoves` — non vide
uniquement pour le seat courant en phase `await-move`.

**R151.** Le `Rng` est injecté, jamais global :

```ts
interface Rng { nextInt(maxExclusive: number): number }
```

Le dé vaut `rng.nextInt(6) + 1`. Le `Rng` est rejouable à graine, condition
nécessaire aux tests déterministes.

**R152.** `applyAction` ne consomme le `Rng` que pour l'action `roll`. Une action
`move` n'en consomme jamais.

**R153.** Le moteur ne connaît ni le réseau, ni les joueurs humains, ni le temps.
Aucune dépendance à `Date.now()`, `Math.random()` ou à une horloge.

---

## 14. Index des cas limites

Chaque ligne doit avoir au moins un test qui cite la règle.

| cas limite | règles |
|---|---|
| Sortie bloquée par un allié sur la case de sortie | R35 |
| Sortie qui capture un adverse | R36, R63 |
| Sortie au 1 sans relance | R115, R117 |
| Choix entre sortir et avancer sur un 6 | R29, R38 |
| Trois 6 consécutifs, coup annulé | R85, R86, R87 |
| Trois 6 consécutifs sans coup légal | R88 |
| Compteur de 6 remis à zéro au changement de joueur | R83, R89 |
| Rebond dans l'échelle | R103, R104, R105 |
| Rebond bloqué par un allié | R106, R107 |
| Rebond qui ne capture pas | R62, R106 |
| Sans `rebond`, cheval injouable au-delà du centre | R66, R109 |
| Arrivée au compte exact | R65, R68 |
| Capture impossible dans l'échelle | R60 |
| Plusieurs chevaux au centre | R11, R54 |
| Arrivée sur un allié interdite, sans repli | R52, R53 |
| Aucun coup légal, main passée par `roll` | R90, R91 |
| Aucun coup légal sur un 6 | R92 |
| `troisEssais`, trois échecs | R110, R111 |
| `troisEssais`, 6 au deuxième lancer | R111, R113 |
| `troisEssais` sans objet si un cheval est en piste | R112 |
| Barrage obligatoire sur un 6 | R122 |
| Barrage infranchissable pour l'adversaire | R121 |
| Barrage : troisième cheval refusé | R120 |
| Barrage jamais formé par une sortie | R35, R124 |
| `aucunSaut` : allié traversé | R126, R127 |
| `aucunSaut` : centre non bloquant | R128 |
| `sortieProtegee` : arrêt adverse interdit sur case vide | R133 |
| `sortieProtegee` : quadrants sans joueur non protégés | R132 |
| Incompatibilité `barrage` + `aucunSaut` refusée serveur | R102, R138 |
| `deuxChevaux` : index de cheval hors bornes | R32, R136 |
| `victoireUnCheval` : fin au premier `pawn-home` | R137 |
| Ordre des événements d'un coup complet | R141 |
| `path` obligatoire et non vide | R48 |
| Action hors phase, hors tour, ou après la fin | R22, R23, R24 |
| Immuabilité de l'état d'entrée | R144 |
| Rejouabilité à graine fixe | R151, R152 |
| Timeout | R94 |
| Attribution des quadrants à 2 et 3 joueurs | R13 |
| `boardIndex` non défini hors circuit | R8 |
