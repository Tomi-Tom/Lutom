# LUTOM — Décisions

Registre des arbitrages. Chaque entrée porte un identifiant stable `Dn`, cité
depuis `RULES.md`. Ce document explique les choix ; `RULES.md` reste la seule
source normative. Une décision annulée garde son numéro et est marquée comme
telle.

---

## A. Arbitrages retenus

**D1 — Position en un seul entier, dans le repère de la couleur.**
Un cheval est décrit par un entier de `-1` à `62`, jamais par un couple
(zone, index). Le circuit, l'échelle et le centre forment une échelle de valeurs
continue, donc « avancer » est toujours une addition. La conversion vers le
plateau physique est un détail d'affichage confiné à `boardIndex` (R7, R8).

**D2 — `seat` et `quadrant` sont deux notions séparées.**
L'ordre de jeu et la géométrie ne coïncident pas dès que la partie compte 2 ou 3
joueurs. Une table `QUADRANT` construite au démarrage évite d'éparpiller des
`if (nbJoueurs === 2)` dans le moteur et le rendu (R12, R13).

**D3 — Le 3e 6 annule le tour, il ne punit pas le cheval.**
Au 3e 6, le tour est annulé dès le dé (novembre 2026 : il était joué puis
annulé, ce qui faisait choisir un cheval pour rien), aucun cheval ne bouge et la
main passe. C'est la borne dure de la boucle de relance, et elle est suffisante : elle
coupe la relance infinie sans introduire de sanction supplémentaire, donc sans
règle asymétrique à équilibrer (R85, R86, R87).

**D4 — Un 3e 6 sans coup légal n'émet pas `turn-cancelled`.** *(Caduque
depuis novembre 2026 : le 3e 6 est résolu au lancer et émet toujours
`turn-cancelled`, coup légal ou non — R88.)*
Aucun coup n'a été joué, il n'y a rien à annuler : `roll` émet
`turn-passed { no-move }` et c'est tout. Émettre les deux événements pour un seul
passage de main obligerait le client à les dédupliquer (R88).

**D5 — `troisEssais` est résolu à l'intérieur d'un seul `applyAction('roll')`.**
Les trois tentatives sont une seule décision du joueur : lancer. Les découper en
trois actions client ouvrirait une fenêtre où le client peut s'arrêter en cours
de route et introduirait un état intermédiaire à protéger côté serveur (R111).

**D6 — Le passage de main sans coup légal appartient à `roll`, pas au client.**
Il n'existe pas d'action `pass`. Si un client pouvait passer, il pourrait passer
à tort ; la détection « aucun coup légal » est déjà dans `legalMoves`, elle reste
au même endroit (R90, R91, R93).

**D7 — Un barrage ne se forme jamais par une sortie d'écurie.**
La règle « sortie impossible si la case de sortie porte un allié » reste
inconditionnelle, même avec `barrage`. Sinon l'écurie pourrait empiler deux
chevaux sur la case de sortie dès les premiers 6 et verrouiller le quart du
plateau le plus sensible, sans que l'adversaire ait eu l'occasion de s'y opposer
(R35, R124).

**D8 — Case de sortie protégée : l'adversaire ne peut pas s'y arrêter, même
vide.**
La variante est écrite « ni y capturer ni s'y arrêter ». On applique la lettre :
la case est interdite comme case d'arrivée à toute autre couleur, occupée ou non.
C'est le seul énoncé sans cas particulier à tester, et il évite d'avoir à
départager « refuge occupé » et « refuge libre » (R133).

**D9 — Seules les cases de sortie des couleurs en jeu sont protégées.**
À 2 ou 3 joueurs, protéger le départ d'un quadrant vide créerait des cases
mortes que personne ne peut occuper et que personne ne défend. La protection
suit le joueur, pas la géométrie (R132).

**D10 — Le barrage est limité au circuit.**
Deux chevaux ne partagent jamais une marche d'échelle. L'échelle est déjà
inaccessible aux adversaires : un mur y serait sans effet, mais il compliquerait
le rebond et le comptage des blocages (R119, R123).

**D11 — Le rebond reste dans l'échelle et ne capture pas.**
Avec un dé à 6 faces, un dépassement fait toujours atterrir entre les marches 1
et 6 : le rebond ne peut pas ramener un cheval sur le circuit, ni croiser un
adverse. La règle « le recul ne capture pas, et une case occupée rend le coup
illégal » est donc, en pratique, un simple blocage par un allié — mais elle est
écrite en toute généralité pour rester vraie si la géométrie change (R106, R107).

**D12 — `path` est obligatoire dans `pawn-moved`.**
L'animation case par case est pilotée par le serveur, pas recalculée par le
client. Cela garantit que le client, le rejeu d'une partie et un éventuel
spectateur affichent exactement le même trajet, rebond compris (R48, R105).

**D13 — `legalMoves` retourne des coups décrits, pas des index de chevaux.**
Le client a besoin de la destination pour surligner, le bot du gain pour
choisir, l'autoplay du coup complet pour le rejouer. Retourner `LegalMove[]`
évite que chacun recalcule la destination — c'est-à-dire réimplémente la règle
(R146, R147).

**D14 — Sortir n'est jamais obligatoire.**
Sur un 6, le joueur choisit librement entre sortir et avancer. Rendre la sortie
prioritaire retirerait la principale décision tactique du jeu et rendrait la
variante `barrage` presque impossible à mettre en place (R38).

**D15 — Le dépassement de temps ne passe pas par le type `Action`.**
`Action` décrit ce qu'un joueur peut vouloir faire ; un timeout est une décision
du serveur. Il est exposé par un point d'entrée distinct `timeoutTurn`, qui
retourne le même couple `{ state, events }` et émet
`turn-passed { timeout }` (R94).

**D16 — `order` dans `game-end` est un classement informatif.**
La partie s'arrête au premier gagnant ; le reste du classement est calculé à
partir de l'état final selon un tri déterministe, uniquement pour l'affichage. Il
ne fait l'objet d'aucune règle de jeu (R98).

**D17 — Premier joueur tiré au sort, sans lancer d'ouverture.**
Un départage au dé ajoute un état de partie supplémentaire, des égalités à
relancer et une attente avant le premier tour, pour un résultat identique à un
tirage (R18, R19).

**D18 — Le dé est tiré par le moteur, via un `Rng` injecté et rejouable.**
Aucun aléa n'existe côté client, et `Math.random()` n'apparaît nulle part dans le
moteur. Une graine fixe rejoue une partie à l'identique, ce qui rend les tests de
scénarios longs possibles (R25, R151, R153).

---

## B. Hors périmètre de la v1

Ces règles existent dans d'autres variantes des petits chevaux. Elles sont
écartées, et le moteur ne prévoit aucun point d'extension pour elles.

**D20 — Deux dés.**
Deux dés changent toute la structure du tour : deux déplacements, un choix
d'ordre, un cheval ou deux, une combinaison à valider. Le type `Action` imposé
(`roll` puis `move` d'un seul cheval) ne le décrit pas, et l'espace des coups
légaux explose. Un seul dé pour la v1.

**D21 — Équipes 2v2.**
Suppose des notions absentes du modèle : allié d'une autre couleur, cases
partagées, capture interdite entre coéquipiers, victoire collective. Cela touche
les règles d'occupation, de capture et de fin de partie à la fois, pour un mode
qui n'a de sens qu'à 4 joueurs.

**D22 — Escalier au chiffre inscrit.**
Variante classique où chaque marche exige le nombre exact inscrit dessus pour
être gravie. Elle allonge fortement la fin de partie, produit des situations où
un joueur ne peut plus rien faire pendant plusieurs tours, et double la
complexité de `legalMoves` dans l'échelle. La montée reste une simple addition
(R42).

**D23 — Arrivée souple.**
Rentrer au centre sans compte exact supprime la tension de fin de partie et rend
la variante `rebond` sans objet. La v1 garde l'arrivée exacte (R65), avec le
rebond activé par défaut comme seule souplesse.

**D24 — Prise douce.**
Faire reculer le cheval pris de quelques cases, le renvoyer au départ de son
quadrant, ou rendre la prise optionnelle : trois manières d'adoucir la capture,
trois règles à équilibrer et à tester. La v1 garde la prise franche, retour à
l'écurie, sans bonus pour le captureur (R56, R58).

**D25 — Sortie obligatoire.**
Obliger à sortir dès que le dé le permet supprime un choix et entre en conflit
direct avec l'obligation de barrage (R122), qui deviendrait alors une seconde
contrainte à arbitrer sur le même dé. Voir D14.

**D26 — Trois 6 punitif avec cheval renvoyé à l'écurie.**
Renvoyer un cheval après trois 6 ajoute une sanction lourde, qui demande de
choisir quel cheval renvoyer et qui peut décider d'une partie sur un jet. Annuler
le coup suffit à borner la relance, ce qui est le seul objectif de la règle
(D3).

**D27 — Plus de 4 joueurs, plateaux alternatifs, tailles de circuit variables.**
La géométrie est figée : 56 cases, 14 par quart, 4 quadrants. Toutes les
constantes en dépendent, y compris la démonstration que le rebond reste dans
l'échelle (D11).

**D28 — Options supplémentaires.**
Les 8 variantes listées sont exhaustives. Toute option non listée est refusée par
`sanitizeOptions` (R102). Une neuvième variante n'est pas une case à cocher :
c'est un croisement à tester avec les huit autres.

---

## C. À rediscuter après la v1

Ces points ne sont pas des règles de jeu ; ils sont volontairement laissés hors
du moteur pour l'instant.

**D30 — Reprise de partie après déconnexion.**
Le moteur est déjà rejouable à graine et l'état est sérialisable, donc rien ne
l'interdit. C'est un sujet serveur et transport, pas un sujet de règles.

**D31 — Bot et autoplay.**
Les deux consomment `legalMoves` telle quelle (R146). Une politique de choix plus
fine qu'« un coup légal au hasard » peut arriver plus tard sans toucher aux
règles.

**D32 — Durée de tour et valeur du timeout.**
Le moteur expose `timeoutTurn` (D15). Depuis novembre 2026, la durée vit dans
`engine/src/pacing.ts` (`TURN_TIMEOUT_MS`, 20 s), à côté des durées
d'affichage, et le serveur la compte à partir de la fin de l'affichage du coup
précédent ; à l'échéance, le coup du robot est joué d'office (R94).
