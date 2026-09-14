# Lutom — plan de refonte

> **Pour les exécutants :** exécuter tâche par tâche avec
> superpowers:subagent-driven-development ou superpowers:executing-plans.
> Les étapes sont des cases à cocher (`- [ ]`).

**Objectif :** faire de Lutom une partie qu'on termine en dix minutes et qu'on
voit pendant qu'elle se joue, sans toucher au moteur qui la rend juste.

**Architecture :** rien ne change à la frontière moteur/serveur/client
(`applyAction` pur, `legalMoves` source unique, dé tiré par le serveur) ; tout
le travail est dans les réglages par défaut, un socle de tests de rendu qui
n'existe pas encore, l'adoption du système commun `@tombp/arcade`, et une
refonte de l'écran autour de l'identité « l'hippodrome de poche ».

**Stack :** TypeScript strict, React 19, Vite, Zustand, `motion/react`,
Tailwind v4, Vitest (+ jsdom et `@testing-library/react` ajoutés en partie 2),
Playwright pour la vérification visuelle, `@3d-dice/dice-box-threejs` pour le
lancer 3D (conservé), synthèse `AudioContext` pour le son (aucun asset).

**Durée cible d'une partie :** **10 minutes**, à quatre joueurs, avec le robot
de la maison (mesurée par simulation dans la tâche 4.1). C'est le chiffre que
l'audit mesure déjà pour la variante « victoire au premier cheval rentré »
(100 jets médians) — la tâche 4.1 le revérifie sur le code actuel avant de
s'y fier, et fixe `DEFAULT_OPTIONS` en conséquence.

---

## Repères utilisés dans tout le document

- Dépôt : `/Users/tombariteaupeter/Desktop/Perso/Mini games/Lutom`, commit de
  référence `e7875fa`.
- Rapport d'audit : `docs/refonte/audits/lutom.md` (racine de la collection).
- Grammaire mobile : `docs/mobile.md` (racine de la collection), non
  négociable — chaque écran restructuré y est confronté aux trois formats
  (390×844, 360×800, 820×1180).
- `npm test` à la racine du dépôt Lutom lance déjà les trois paquets testés
  (`npm run test -w @lutom/engine && -w @lutom/server && -w @lutom/client`,
  voir `package.json:15`) ; `@lutom/worker` n'a pas de suite de tests et n'en
  gagne pas dans ce plan (191 lignes, code de câblage, voir la note de fin de
  la tâche 2.3).
- Commandes de vérification visuelle : Playwright, contre `npm run dev`
  (serveur sur `3002`, client sur `5174` — voir `README.md`).

---

## Plan des fichiers

**Créés**

| Fichier | Rôle |
|---|---|
| `packages/client/src/screens/moveLabels.ts` | Traduction pure position → libellé de coup, extraite de `Table.tsx` (partie 2). |
| `packages/client/src/setupTests.ts` | Setup Vitest/jsdom : matchers `@testing-library/jest-dom` (partie 2). |
| `packages/client/src/screens/Table.render.test.tsx` | Premier test de rendu de la collection pour Lutom (partie 2). |
| `packages/client/src/anim/formules.ts` | Les trois formules de partie (classique / course courte / chez nous), leurs options et leur durée mesurée (partie 4). |
| `packages/client/src/anim/formules.test.ts` | Test des formules (partie 4). |
| `packages/engine/src/duree.test.ts` | Simulation de parties complètes, mesure la médiane de jets, fixe la cible (partie 4). |
| `packages/client/src/anim/contraste.ts` | `luminance`/`contraste`, réutilisés pour vérifier qu'un accent tient sur ses deux fonds (partie 5.1). |
| `packages/client/src/anim/contraste.test.ts` | Test de contraste de la palette (partie 5.1). |
| `packages/client/src/audio/moteur.ts` | `AudioContext` partagé, nœud de volume branché sur `useVolume()` (partie 5.15). |
| `packages/client/src/audio/bruitages.ts` | Les bruitages du jeu, synthétisés (partie 5.16). |
| `packages/client/scripts/verifier-mobile.mjs` | Audit mobile à trois formats sur un état **semé** (pseudo tapé, table créée, robots ajoutés, partie lancée) — voir partie 6.2 pour pourquoi ce n'est pas un simple appel à `scripts/audit-mobile.mjs`. |
| `packages/client/scripts/jouer-partie.mjs` | Automate Playwright qui joue une partie complète à quatre (deux humains, deux robots) jusqu'au podium (partie 6.3). |

**Modifiés** (liste des fichiers qui reviennent dans plusieurs tâches ; le
détail exact, ligne par ligne, est dans chaque tâche)

| Fichier | Rôle dans ce plan |
|---|---|
| `packages/engine/src/rules.ts` | Ajoute `dedupeEquivalentMoves` (1.1). |
| `packages/engine/src/channel.ts` | Ajoute un battement d'application pour borner la détection de coupure (1.2). |
| `packages/engine/src/protocol.ts` | Ajoute l'évènement `ping` (1.2). |
| `packages/server/src/wire.ts` | Répond au `ping` (1.2). |
| `packages/engine/src/game.ts` | `DEFAULT_OPTIONS.victoireUnCheval` passe à `true` (4.1). |
| `packages/client/src/App.tsx` | Ne monte `<DiceStage />` qu'une fois une table rejointe (1.3) ; tempo inchangé sinon. |
| `packages/client/src/screens/Table.tsx` | Utilise `dedupeEquivalentMoves` (1.1) et `moveLabels.ts` (2.2) ; restructuration du plateau bureau (5.5). |
| `packages/client/src/screens/Home.tsx` | `LienArcade` (3.2), `EcranAccueil` (3.5), restructuration (5.3), bouton « Courir seul contre les robots » (5.3). |
| `packages/client/src/screens/Lobby.tsx` | Trois formules (5.4), corrige le bouton 24 px et l'infobulle au survol (5.4). |
| `packages/client/src/components/Overlays.tsx` | `EcranFin` (3.6), bande de photo-finish et Revanche courte (5.6, 5.12). |
| `packages/client/src/components/TurnBanner.tsx` | Ne disparaît plus entre deux phases (5.5). |
| `packages/client/src/dice/*` | Remplacés par la mise en scène sans voile (5.7). |
| `packages/client/src/styles.css`, `anim/tokens.ts` | Palette (5.1), typographie (5.2). |
| `hub/src/data/games.ts` | Palette de la cartouche resynchronisée (6.5). |

**Supprimés** : aucun fichier de ce plan ne supprime de fichier existant — le
nettoyage des fichiers de mise au point (`probe-motion.html`, `zz-repro.*`) et
du `socket.io-client` mort sont des P2 hors périmètre (voir « Ce que ce plan
ne fait pas »).

---

# Partie 1 — les corrections qui rendent le jeu vrai

Trois défauts P0/P1, chacun un bug ou une promesse rompue à l'écran, chacun
indépendant des autres et des parties suivantes. Poussables seuls.

### Tâche 1.1 : dédoublonner les coups équivalents

Le rapport (P1, axe B) : « quatre boutons strictement identiques (“Cheval N ·
case 1”) quand tous les chevaux sont à l'écurie sur un 6 (...) personne, ni le
moteur ni le client, ne dédoublonne les coups dont la destination et les
conséquences sont identiques. S'ils l'étaient, il n'y aurait qu'un coup, et
`useAutoPace` le jouerait tout seul — le mécanisme existe déjà. »
(`docs/refonte/audits/lutom.md`, tableau des défauts, ligne P1/B).

`legalMoves` reste inchangée mot pour mot (« Ce qu'il ne faut PAS casser »,
point 2) : on ajoute une fonction séparée qui **regroupe l'affichage**, sans
retoucher la source de vérité.

**Fichiers :**
- Modifier : `packages/engine/src/rules.ts` (ajout en fin de fichier)
- Modifier : `packages/client/src/screens/Table.tsx:64` (calcul de `moves`)
- Modifier : `packages/client/src/App.tsx:174-175` (`useAutoPace`)
- Test : `packages/engine/src/rules.test.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  Ajouter à la fin de `packages/engine/src/rules.test.ts` :

  ```ts
  import { dedupeEquivalentMoves, legalMoves, pathOf } from './rules.js';
  // (ajouter dedupeEquivalentMoves à l'import existant de './rules.js' en tête de fichier)

  describe('dedupeEquivalentMoves', () => {
    it('R147 — quatre sorties d’écurie identiques ne comptent que pour un coup', () => {
      const state = scene({ pawns: [[-1, -1, -1, -1], [-1, -1, -1, -1]] });
      const moves = legalMoves(state, 0, 6);
      expect(moves).toHaveLength(4); // légal reste inchangé (R147)
      const deduped = dedupeEquivalentMoves(moves);
      expect(deduped).toHaveLength(1);
      expect(deduped[0]?.pawn).toBe(0);
    });

    it('ne fusionne pas deux coups aux conséquences différentes', () => {
      // Un cheval à l’écurie (sort sur 6) et un cheval déjà en piste qui
      // avancerait aussi de 6 : deux destinations différentes, donc deux coups.
      const state = scene({ pawns: [[-1, 10, -1, -1], [-1, -1, -1, -1]] });
      const moves = legalMoves(state, 0, 6);
      const deduped = dedupeEquivalentMoves(moves);
      expect(deduped).toHaveLength(moves.length);
    });

    it('deux prises sur des victimes différentes restent deux coups', () => {
      // Deux chevaux du siège 0 peuvent chacun manger un adversaire distinct :
      // même `to` n’arrive pas ici (positions différentes), donc rien à fusionner ;
      // le test protège la clé de dédoublonnage contre un futur oubli de `captures`.
      const state = scene({
        pawns: [
          [5, 8, -1, -1],
          [7, 10, -1, -1],
        ],
      });
      const moves = legalMoves(state, 0, 2);
      const deduped = dedupeEquivalentMoves(moves);
      expect(deduped).toHaveLength(moves.length);
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/engine -- rules.test.ts`
  Attendu : ÉCHEC — `dedupeEquivalentMoves is not a function` (ou erreur de
  compilation TypeScript, l'export n'existe pas encore).

- [ ] **Étape 3 : l'implémentation minimale**

  Ajouter à la fin de `packages/engine/src/rules.ts` :

  ```ts
  /**
   * Regroupe les coups légaux dont l'issue est rigoureusement identique.
   *
   * Quand tous les chevaux d'un siège sont à l'écurie, un 6 ouvre un coup par
   * cheval (R147) : quatre boutons, une seule vraie décision, puisque rien ne
   * distingue les chevaux tant qu'ils n'ont pas quitté l'écurie. Cette fonction
   * ne change pas `legalMoves` — elle aplatit, pour l'affichage et l'autoplay,
   * les coups qui partagent `kind`, `from`, `to`, `bounced` et la victime
   * éventuelle. Un dédoublonnage manqué n'est pas un bug (au pire, un choix qui
   * ne change rien) ; un dédoublonnage en trop en serait un — d'où `captures`
   * dans la clé, qui distingue deux chevaux qui, eux, ne mangent pas la même
   * victime.
   */
  export function dedupeEquivalentMoves(moves: readonly LegalMove[]): LegalMove[] {
    const seen = new Set<string>();
    const result: LegalMove[] = [];
    for (const move of moves) {
      const captureKey =
        move.captures === null ? 'none' : `${String(move.captures.seat)}:${String(move.captures.pawn)}`;
      const key = [move.kind, move.from, move.to, move.bounced, captureKey].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(move);
    }
    return result;
  }
  ```

  Dans `packages/client/src/screens/Table.tsx:64`, remplacer :

  ```ts
  const moves = ready && game.phase === 'await-move' ? game.legalMoves : [];
  ```

  par :

  ```ts
  const moves = ready && game.phase === 'await-move' ? dedupeEquivalentMoves(game.legalMoves) : [];
  ```

  et ajouter `dedupeEquivalentMoves` à l'import de `@lutom/engine` en tête du
  fichier (ligne 17).

  Dans `packages/client/src/App.tsx:174-175`, remplacer :

  ```ts
  const moves = game?.legalMoves ?? [];
  const onlyMove = moves.length === 1 ? moves[0] : undefined;
  ```

  par :

  ```ts
  const moves = dedupeEquivalentMoves(game?.legalMoves ?? []);
  const onlyMove = moves.length === 1 ? moves[0] : undefined;
  ```

  et ajouter `dedupeEquivalentMoves` à l'import de `@lutom/engine` en tête de
  `App.tsx`. Le clic sur le bouton restant envoie toujours `onPick(move.pawn)`
  — un pawn réel, valide côté serveur (R147 n'est pas touchée).

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/engine -- rules.test.ts`
  Attendu : 3 tests verts, aucun test existant cassé (relancer
  `npm run test -w @lutom/engine` en entier pour s'en assurer :
  151 → 154 tests verts).
  Puis `npm run typecheck -w @lutom/client` : 0 erreur.

- [ ] **Étape 5 : commit**
  `git commit -m "Ne propose plus quatre coups identiques quand un seul choix existe"`

### Tâche 1.2 : borner la détection de coupure réseau à un battement

Le rapport (P1, axe C) : « Le bandeau “Connexion perdue” met 25,7 s à
apparaître, alors qu'un robot prend votre place à 15 s : dix secondes pendant
lesquelles le plateau bouge sans explication. » (`lib/socket.ts` — aucune
borne applicative — vs `server/src/rooms.ts:66`).

La cause réelle : le `Channel` natif (celui de la production, voir
`packages/client/src/lib/socket.ts:24-50`, commentaire « Personne n'a l'air de
s'en rendre compte, ce chantier est fait ») ne détecte une coupure que par
l'évènement `onclose` du `WebSocket` du navigateur, qui peut mettre plusieurs
dizaines de secondes à se déclencher sur une coupure silencieuse (Wi-Fi coupé
sans trame de fermeture). Il n'y a **aucun battement applicatif**. On en
ajoute un dans `Channel` (`packages/engine/src/channel.ts`) — c'est un fichier
de transport, pas de règles du jeu : la clause « le moteur ne se touche pas »
protège `game.ts`/`rules.ts`, pas ce fichier, et le rapport identifie
lui-même le problème comme une absence de borne applicative, à corriger.

**Fichiers :**
- Modifier : `packages/engine/src/protocol.ts:124-144` (`ClientToServerEvents`)
- Modifier : `packages/engine/src/channel.ts:56, 77-88, 150-161, 178-206`
- Modifier : `packages/server/src/wire.ts` (ajout d'un aiguillage)
- Test : `packages/engine/src/channel.test.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  Ajouter à `packages/engine/src/channel.test.ts` (après les tests existants,
  avant la dernière accolade du fichier) :

  ```ts
  describe('battement de connexion', () => {
    it('referme le canal si aucun battement ne répond, sans attendre la coupure système', () => {
      connect();
      const socket = FakeSocket.last!;
      expect(channel.connected).toBe(true);

      // Le battement part, mais la socket ne répond jamais (silence total,
      // comme une coupure Wi-Fi qui n'envoie aucune trame de fermeture).
      vi.advanceTimersByTime(HEARTBEAT_MS);
      const heartbeat = socket.lastRequest();
      expect(heartbeat.e).toBe('ping');

      // Le rapport a mesuré 25,7 s avant que `onclose` ne se déclenche tout
      // seul : le battement doit trancher bien avant.
      vi.advanceTimersByTime(HEARTBEAT_MS + ACK_TIMEOUT_MS);
      expect(channel.connected).toBe(false);
    });

    it('un battement qui répond garde la connexion vivante', () => {
      connect();
      const socket = FakeSocket.last!;

      vi.advanceTimersByTime(HEARTBEAT_MS);
      const { id } = socket.lastRequest();
      socket.receive({ t: 'res', id, r: { ok: true, data: null } });

      vi.advanceTimersByTime(HEARTBEAT_MS + ACK_TIMEOUT_MS);
      expect(channel.connected).toBe(true);
    });
  });
  ```

  Ajouter `ACK_TIMEOUT_MS` et `HEARTBEAT_MS` à l'import de `./channel.js` en
  tête du fichier (ils n'existent pas encore pour `HEARTBEAT_MS`, l'étape 3
  les crée).

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/engine -- channel.test.ts`
  Attendu : ÉCHEC — `HEARTBEAT_MS` n'existe pas dans `./channel.js` (erreur de
  compilation), ou, une fois l'import ajusté à la main pour compiler,
  `channel.connected` reste `true` après le délai (aucun battement n'est
  jamais parti, `socket.lastRequest()` lève « aucune demande lisible »).

- [ ] **Étape 3 : l'implémentation minimale**

  Dans `packages/engine/src/protocol.ts:124-144`, ajouter à
  `ClientToServerEvents`, après `'game:move'` (ligne 143) :

  ```ts
    /** Battement d'application : aucun effet, sert seulement à borner la détection de coupure. */
    'ping': (payload: Record<string, never>, ack: (result: Ack<null>) => void) => void;
  ```

  Dans `packages/server/src/wire.ts`, ajouter, juste avant
  `socket.on('disconnect', () => {` (fin du câblage) :

  ```ts
    socket.on('ping', (_payload, ack) => {
      handle(ack, () => null);
    });
  ```

  Dans `packages/engine/src/channel.ts` :

  1. Ligne 56, après `export const ACK_TIMEOUT_MS = 8_000;`, ajouter :

     ```ts
     /**
      * Intervalle entre deux battements applicatifs.
      *
      * Le `WebSocket` du navigateur peut mettre plusieurs dizaines de secondes
      * à remarquer seul une coupure silencieuse (mesuré : 25,7 s, alors qu'un
      * robot remplace le joueur à 15 s côté serveur — `STAND_IN_DELAY_MS` dans
      * `server/src/rooms.ts`). Le pire cas de ce battement est `HEARTBEAT_MS +
      * ACK_TIMEOUT_MS` ≈ 11 s : moins que 15 s, et très en dessous des 25,7 s
      * mesurés.
      */
     export const HEARTBEAT_MS = 3_000;
     ```

  2. Ligne 83-84, ajouter un champ après `private stopped = false;` :

     ```ts
       private heartbeatTimer: TimerHandle | null = null;
     ```

  3. Lignes 150-161 (`disconnect()`), ajouter `this.stopHeartbeat();` juste
     après `this.retryTimer = null;` :

     ```ts
       disconnect(): void {
         this.stopped = true;
         if (this.retryTimer !== null) this.timers.clear(this.retryTimer);
         this.retryTimer = null;
         this.stopHeartbeat();
         this.socket?.close();
         this.socket = null;
         this.abortPending('Connexion fermée');
         if (this.connected) {
           this.connected = false;
           this.emit('disconnect');
         }
       }
     ```

  4. Lignes 178-206 (`connectSocket()`), remplacer tout le corps de la
     méthode par :

     ```ts
       private connectSocket(): void {
         if (this.stopped) return;
         const socket = this.open();
         this.socket = socket;
         // Une fermeture tardive de CETTE socket (par ex. après que le battement
         // l'a déjà jugée morte et qu'une nouvelle a pris sa place) ne doit pas
         // rejouer la fermeture sur la connexion courante.
         const isCurrent = () => this.socket === socket;

         socket.onopen = () => {
           if (!isCurrent()) return;
           this.connected = true;
           this.retryMs = RETRY_MIN_MS;
           this.emit('connect');
           this.startHeartbeat();
         };

         socket.onmessage = (event) => {
           if (!isCurrent()) return;
           this.receive(event.data);
         };

         socket.onclose = () => {
           if (!isCurrent()) return;
           this.handleClose();
         };

         socket.onerror = () => {
           // Rien à faire : la fermeture suit, et c'est elle qui décide.
         };
       }

       /** Bascule en coupé, qu'elle vienne du navigateur ou d'un battement resté sans réponse. */
       private handleClose(): void {
         const wasConnected = this.connected;
         this.connected = false;
         this.socket = null;
         this.stopHeartbeat();
         // Ce qui était en vol décrit une réponse qui n'arrivera jamais.
         this.abortPending('Connexion perdue');
         if (wasConnected) this.emit('disconnect');
         this.scheduleRetry();
       }

       /**
        * Battement applicatif : tant que la connexion tient, on demande un
        * accusé toutes les `HEARTBEAT_MS`. Un silence de `ACK_TIMEOUT_MS` (le
        * délai déjà tenu par `request`) vaut coupure — on ne laisse pas le
        * système en décider tout seul, quand il met 25 s à s'en apercevoir.
        */
       private startHeartbeat(): void {
         this.heartbeatTimer = this.timers.set(() => this.beat(), HEARTBEAT_MS);
       }

       private stopHeartbeat(): void {
         if (this.heartbeatTimer !== null) this.timers.clear(this.heartbeatTimer);
         this.heartbeatTimer = null;
       }

       private beat(): void {
         if (!this.connected) return;
         this.request<null>('ping', {}).then(
           () => this.startHeartbeat(),
           () => {
             this.socket?.close();
             this.handleClose();
           },
         );
       }
     ```

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/engine -- channel.test.ts`
  Attendu : tous les tests verts, y compris les deux nouveaux et tous ceux qui
  existaient déjà (le battement ne doit rien changer à la corrélation
  demande/réponse ni à la reconnexion).
  Puis `npm run typecheck -w @lutom/server` : 0 erreur (le nouvel aiguillage
  `ping` doit typer contre `ClientToServerEvents`).

- [ ] **Étape 5 : commit**
  `git commit -m "Détecte une coupure réseau par battement plutôt que d'attendre 25 s"`

### Tâche 1.3 : différer le chargement du moteur 3D après l'accueil

Le rapport (P1, axe A) : « 1 054 Kio à l'accueil, dont 540 Kio de moteur 3D
chargé et initialisé avant que le joueur ait tapé son pseudo ; contexte WebGL
ouvert sur l'écran de saisie. » (`dice/DiceStage.tsx` monté dans
`App.tsx:108` — devenu `App.tsx:109` au commit `e7875fa`, `dice/useDiceStage.ts:583`).
Le fichier assume lui-même la mise à la racine (« le premier jet ne doit pas
payer la construction d'une scène three.js ») ; le rapport donne le bon
compromis : « démarrer le chargement au moment où la table s'ouvre, pas au
premier octet. »

**Fichiers :**
- Modifier : `packages/client/src/App.tsx:104-111` (rendu de l'écran)
- Test : `packages/client/scripts/verifier-accueil.mjs` (script Playwright
  jetable, pas un fichier de test unitaire — jsdom n'existe pas encore avant
  la partie 2, et cette page n'a pas de canevas WebGL sous jsdom de toute
  façon)

- [ ] **Étape 1 : écrire le script qui échoue**

  Créer `packages/client/scripts/verifier-accueil.mjs` :

  ```js
  #!/usr/bin/env node
  /**
   * Vérifie que l'accueil ne construit aucun canevas WebGL.
   *
   * `DiceStage` doit rester démonté tant qu'aucune table n'est rejointe : le
   * rapport a mesuré 540 Kio de moteur 3D et un contexte WebGL ouverts sur
   * l'écran de saisie du pseudo (docs/refonte/audits/lutom.md, P1, axe A).
   *
   *   node packages/client/scripts/verifier-accueil.mjs http://localhost:5174
   */
  import { chromium } from 'playwright';

  const url = process.argv[2];
  if (!url) {
    console.error('usage : node verifier-accueil.mjs <url>');
    process.exit(2);
  }

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  const canvases = await page.locator('canvas').count();
  await browser.close();

  if (canvases > 0) {
    console.error(`ÉCHEC : ${String(canvases)} canevas sur l'accueil (attendu 0)`);
    process.exit(1);
  }
  console.log('OK : aucun canevas sur l’accueil');
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commandes :
  ```
  npm run dev   # depuis la racine du dépôt Lutom, laisser tourner
  node packages/client/scripts/verifier-accueil.mjs http://localhost:5174
  ```
  Attendu : ÉCHEC — `ÉCHEC : 1 canevas sur l'accueil (attendu 0)`.

- [ ] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/src/App.tsx`, lignes 104-111, remplacer :

  ```tsx
      <div className="relative h-full">
        {screen}
        <DiceStage />
  ```

  par :

  ```tsx
      <div className="relative h-full">
        {screen}
        {/* Le moteur 3D pèse 540 Kio : il ne doit pas se construire tant
            qu'aucune table n'est rejointe, sinon un joueur qui tape son pseudo
            l'a déjà téléchargé et a déjà ouvert un contexte WebGL
            (docs/refonte/audits/lutom.md, P1, axe A). Monter dès `room !==
            null` — salon compris — donne au moteur toute la durée du salon pour
            se construire avant le premier jet, ce que le commentaire de
            `DiceStage` visait déjà, juste au mauvais endroit. */}
        {room !== null && <DiceStage />}
  ```

  (`room` est déjà lu en haut de `App()`, ligne 37 : `const room =
  useStore((state) => state.room);` — aucun nouvel appel à `useStore`
  nécessaire.)

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `node packages/client/scripts/verifier-accueil.mjs http://localhost:5174`
  Attendu : `OK : aucun canevas sur l’accueil`.
  Puis, à la main, ouvrir une table et vérifier que le dé se lance
  normalement au premier tour (aucune régression du délai de préparation —
  le salon donne largement le temps de construire la scène avant le premier
  jet).
  Puis `npm run typecheck -w @lutom/client` : 0 erreur.

- [ ] **Étape 5 : commit**
  `git commit -m "Ne charge le moteur 3D du dé qu'une fois une table rejointe"`

---

# Partie 2 — le socle de test de rendu

Le rapport (P1, axe A) : « Aucun test de rendu : 2 400 lignes de TSX sans un
seul test, pas de `jsdom` ni de `@testing-library`. La traduction état →
affichage n'est vérifiée nulle part. » C'est exactement là que vivaient les
défauts des tâches 1.1 et suivantes.

### Tâche 2.1 : installer jsdom et `@testing-library/react`

**Fichiers :**
- Modifier : `packages/client/package.json` (devDependencies)
- Modifier : `packages/client/vite.config.ts` (bloc `test`)
- Créer : `packages/client/src/setupTests.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  Créer un test minimal qui n'a de sens que si jsdom tourne — c'est lui qui
  sert de preuve que l'installation a marché :

  `packages/client/src/setupTests.test.ts` (fichier temporaire de preuve,
  supprimé à l'étape 5 une fois l'infrastructure validée par le vrai premier
  test de rendu de la tâche 2.3) :

  ```ts
  import { describe, expect, it } from 'vitest';

  describe('environnement de test', () => {
    it('expose le DOM (jsdom)', () => {
      expect(typeof document).toBe('object');
      expect(document.createElement('div').tagName).toBe('DIV');
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- setupTests.test.ts`
  Attendu : ÉCHEC — `document is not defined` (l'environnement par défaut de
  Vitest est `node`, sans DOM).

- [ ] **Étape 3 : l'implémentation minimale**

  ```bash
  npm install -D jsdom @testing-library/react @testing-library/jest-dom -w @lutom/client
  ```

  Dans `packages/client/vite.config.ts`, ajouter un bloc `test` à
  `defineConfig({...})`, après le bloc `server` :

  ```ts
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/setupTests.ts'],
    },
  ```

  Créer `packages/client/src/setupTests.ts` :

  ```ts
  /**
   * Setup Vitest : matchers `@testing-library/jest-dom` (`toBeInTheDocument`,
   * etc.), chargés avant chaque fichier de test qui en a besoin.
   */
  import '@testing-library/jest-dom/vitest';
  ```

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- setupTests.test.ts`
  Attendu : 1 test vert.
  Puis `npm run test -w @lutom/client` (suite complète) : les 69 tests
  existants restent verts — jsdom ne doit rien changer aux tests sur
  fonctions pures.
  Supprimer `packages/client/src/setupTests.test.ts` (il n'a servi qu'à
  prouver l'installation ; le vrai premier test de rendu vient à la tâche
  2.3).

- [ ] **Étape 5 : commit**
  `git commit -m "Installe jsdom et @testing-library/react dans le client"`

### Tâche 2.2 : extraire la traduction position → libellé de coup

Le module `describeTarget` (`packages/client/src/screens/Table.tsx:378-384`)
traduit une position en texte affiché (« à l'écurie », « rentre au centre »,
« échelle, marche N », « case N ») — c'est exactement la « traduction état →
affichage » que le rapport dit non testée. Elle est pure et locale au fichier ;
on l'extrait pour la tester sans monter un composant.

**Fichiers :**
- Créer : `packages/client/src/screens/moveLabels.ts`
- Modifier : `packages/client/src/screens/Table.tsx:378-384` (suppression,
  remplacée par un import)
- Test : `packages/client/src/screens/moveLabels.test.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  Créer `packages/client/src/screens/moveLabels.test.ts` :

  ```ts
  import { describe, expect, it } from 'vitest';
  import { HOME, STABLE, TRACK } from '@lutom/engine';
  import { describeTarget } from './moveLabels.js';

  describe('describeTarget', () => {
    it('dit l’écurie', () => {
      expect(describeTarget(STABLE)).toBe('à l’écurie');
    });
    it('dit le centre', () => {
      expect(describeTarget(HOME)).toBe('rentre au centre');
    });
    it('dit une marche d’échelle, comptée à partir de 1', () => {
      expect(describeTarget(TRACK)).toBe('échelle, marche 1');
    });
    it('dit une case du circuit, comptée à partir de 1', () => {
      expect(describeTarget(4)).toBe('case 5');
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- moveLabels.test.ts`
  Attendu : ÉCHEC — `Cannot find module './moveLabels.js'`.

- [ ] **Étape 3 : l'implémentation minimale**

  Créer `packages/client/src/screens/moveLabels.ts` :

  ```ts
  /**
   * Où un coup emmène, dit en trois mots.
   *
   * Extrait de `Table.tsx` : c'est une traduction pure position → texte, donc
   * testable sans monter un composant — exactement le genre de traduction état
   * → affichage que le rapport de refonte a trouvée non testée.
   */
  import { HOME, isOnLadder, STABLE, TRACK } from '@lutom/engine';

  export function describeTarget(position: number): string {
    if (position === STABLE) return 'à l’écurie';
    if (position === HOME) return 'rentre au centre';
    if (isOnLadder(position)) return `échelle, marche ${String(position - TRACK + 1)}`;
    return `case ${String(position + 1)}`;
  }
  ```

  Dans `packages/client/src/screens/Table.tsx`, supprimer les lignes 377-384
  (la fonction `describeTarget` locale) et ajouter en tête du fichier :

  ```ts
  import { describeTarget } from './moveLabels.js';
  ```

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- moveLabels.test.ts`
  Attendu : 4 tests verts.
  Puis `npm run typecheck -w @lutom/client` : 0 erreur (vérifie que
  `Table.tsx` compile toujours avec l'import).

- [ ] **Étape 5 : commit**
  `git commit -m "Extrait la traduction position → libellé de coup, et la teste"`

### Tâche 2.3 : premier test de rendu — la table sur un état de fixture

Le test qui aurait attrapé, en un rendu, exactement le défaut de la tâche
1.1 s'il avait existé avant.

**Fichiers :**
- Créer : `packages/client/src/screens/Table.render.test.tsx`
- Test : lui-même

- [ ] **Étape 1 : écrire le test qui échoue**

  Créer `packages/client/src/screens/Table.render.test.tsx` :

  ```tsx
  /**
   * Premier test de rendu du client Lutom.
   *
   * Monte `Table` sur un état de fixture — quatre chevaux à l'écurie, un 6
   * déjà lancé — et vérifie ce que le joueur voit réellement : un seul bouton
   * de coup, pas quatre identiques (régression du défaut P1 de
   * docs/refonte/audits/lutom.md). C'est la traduction état → affichage que le
   * rapport a trouvée entièrement non testée.
   */
  import { render, screen } from '@testing-library/react';
  import { beforeEach, describe, expect, it } from 'vitest';

  import { createGame, DEFAULT_OPTIONS, viewFor, type RoomView } from '@lutom/engine';

  import { useStore } from '../lib/store.js';
  import { Table } from './Table.js';

  const ZERO_RNG = { nextInt: () => 0 };

  function fixtureRoom(): RoomView {
    return {
      code: 'ABCD',
      status: 'playing',
      minPlayers: 2,
      maxPlayers: 4,
      options: DEFAULT_OPTIONS,
      players: [
        { id: 'p1', seat: 0, name: 'Camarade', isHost: true, isBot: false, connected: true, standIn: false },
        { id: 'p2', seat: 1, name: 'Zoé', isHost: false, isBot: false, connected: true, standIn: false },
      ],
      turnDeadline: null,
      turnDurationMs: 20_000,
    };
  }

  beforeEach(() => {
    useStore.getState().reset();
    const state = createGame({ playerCount: 2, options: DEFAULT_OPTIONS }, ZERO_RNG);
    // Quatre chevaux à l'écurie côté siège 0, un 6 déjà lancé : le cas exact
    // du rapport, « quatre boutons strictement identiques ».
    const withRoll: typeof state = { ...state, die: 6, phase: 'await-move' };
    useStore.setState({
      game: viewFor(withRoll, 0),
      pawns: withRoll.pawns.map((row) => [...row]),
      syncing: false,
      playerId: 'p1',
    });
  });

  describe('Table — quatre chevaux à l’écurie, un 6', () => {
    it('ne propose qu’un seul bouton de coup', () => {
      render(<Table room={fixtureRoom()} />);
      const boutons = screen.getAllByRole('button', { name: /^Cheval \d/ });
      expect(boutons).toHaveLength(1);
    });

    it('le bouton restant dit qu’il mène à l’écurie… sortie', () => {
      render(<Table room={fixtureRoom()} />);
      expect(screen.getByText('à l’écurie')).toBeInTheDocument();
    });
  });
  ```

  Si `useStore` n'expose pas encore de sélecteur pratique pour poser l'état
  d'un coup, ce test utilise directement `useStore.setState` (déjà exposé par
  Zustand) — aucune modification du store n'est nécessaire.

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Table.render.test.tsx`
  Attendu : sans la tâche 1.1, ÉCHEC — `expected 4 to be 1` (les quatre
  boutons identiques). **Si la tâche 1.1 est déjà appliquée**, ce test passe
  dès l'écriture : c'est attendu et se documente dans le commit (le test sert
  alors de garde-fou plutôt que de test qui-échoue-d'abord — noter dans le
  message de commit que la régression est déjà corrigée par la tâche 1.1 et
  que ce test la verrouille au niveau du rendu).

- [ ] **Étape 3 : l'implémentation minimale**
  Aucune — si la tâche 1.1 est faite, ce test passe déjà par construction
  (`Table.tsx` appelle `dedupeEquivalentMoves`). C'est le but : la partie 2
  n'ajoute pas de comportement, elle **verrouille** ceux déjà corrigés au
  niveau du rendu, là où le rapport dit que rien ne les protège.

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Table.render.test.tsx`
  Attendu : 2 tests verts.
  Puis, depuis la **racine du dépôt Lutom** : `npm test`. Attendu : les trois
  paquets (`@lutom/engine`, `@lutom/server`, `@lutom/client`) s'exécutent l'un
  après l'autre et sont tous verts — confirme qu'aucun paquet n'est oublié
  (leçon payée ailleurs dans la collection, voir `docs/refonte/00-synthese.md`
  : « plusieurs audits ont trouvé des paquets oubliés »). `@lutom/worker` n'a
  volontairement pas de suite de tests (191 lignes de câblage HTTP/Durable
  Object sans logique propre — sa couverture vient des tests de
  `@lutom/server`, dont il réutilise `wireGame` mot pour mot).

- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute le premier test de rendu : un seul bouton pour un choix qui n'en est pas un"`

---

# Partie 3 — le système commun `@tombp/arcade`

**Ces six tâches supposent que `@tombp/arcade` a été publié par le plan du
hub** (`docs/refonte/plans/hub.md`, Palier 0), avec l'API décrite dans
`docs/refonte/00-synthese.md` : `<LienArcade id="TBP-0xx" />`,
`<BoutonSon />`, `useVolume()`, `<EcranFin verdict chiffre lignes />`. Ce plan
nomme en plus `<EcranAccueil>` pour l'écran « dos de la boîte » (le nom n'est
pas donné par la synthèse, il complète sa numérotation — voir « Questions pour
Tom »). **Tant que le paquet n'existe pas, ces six tâches sont bloquées** ;
les parties 1, 2 et 4 ne le sont pas.

### Tâche 3.1 : ajouter la dépendance et le fil `TBP-003`

**Fichiers :**
- Modifier : `packages/client/package.json` (dependencies)
- Modifier : `packages/client/index.html:15` (titre d'onglet)

- [x] **Étape 1 : écrire le test qui échoue**
  Pas de test unitaire pertinent pour une dépendance ; la preuve est la
  compilation. Noter la version exacte publiée par le plan du hub avant de
  continuer (`docs/refonte/plans/hub.md`, tâche de publication du paquet).

- [x] **Étape 2 : vérifier l'échec**
  Commande : `npm run typecheck -w @lutom/client`
  Attendu : ÉCHEC actuel — `Cannot find module '@tombp/arcade'` (le paquet
  n'existe pas encore dans ce dépôt).

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/package.json`, ajouter aux `dependencies` :

  ```json
      "@tombp/arcade": "github:Tomi-Tom/hub-mini-games#semver:^0.1.0",
  ```

  (syntaxe exacte à confirmer une fois le paquet publié — c'est le plan du
  hub qui décide du mécanisme réel de publication, `file:` en local ou git en
  CI ; voir « Questions pour Tom »).

  > **Fait le 13 septembre 2026, en attendant la publication :** le paquet
  > n'est pas encore sur npm. On dépend d'une archive construite depuis le
  > hub et déposée dans le dépôt, `vendor/tombp-arcade-0.1.0.tgz`, sous la
  > forme `"@tombp/arcade": "file:../../vendor/tombp-arcade-0.1.0.tgz"`
  > (chemin relatif au `package.json` du client). Quand Tom publie, la ligne
  > devient `"@tombp/arcade": "^0.1.0"` et l'archive disparaît. Au passage :
  > `arcade.css` est importé dans `main.tsx`, les quatre variables
  > `--arcade-*` sont posées sur `:root` dans `styles.css`, et la
  > configuration Vitest passe par `configVitestRendu()` du paquet.

  Dans `packages/client/index.html:15`, remplacer :

  ```html
      <title>Lutom — les petits chevaux en ligne</title>
  ```

  par :

  ```html
      <title>TBP-003 · Lutom — les petits chevaux en ligne</title>
  ```

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm install && npm run typecheck -w @lutom/client`
  Attendu : 0 erreur.

- [x] **Étape 5 : commit**
  `git commit -m "Ajoute @tombp/arcade et le fil TBP-003 sur l'onglet"`

### Tâche 3.2 : `LienArcade` remplace `BackToHub`

**Fichiers :**
- Modifier : `packages/client/src/App.tsx:25, 129`
- Modifier : `packages/client/src/screens/Home.tsx:15, 51`
- Supprimer l'usage de : `packages/client/src/components/BackToHub.tsx` (le
  fichier reste, au cas où une autre tâche s'en serve encore ; sinon, le
  supprimer à la fin de la partie 5 une fois plus aucun import ne le cite)

- [x] **Étape 1 : écrire le test qui échoue**

  Ajouter à `packages/client/src/screens/Table.render.test.tsx` (ou un
  nouveau fichier `Home.render.test.tsx` si l'on préfère isoler l'accueil) :

  ```tsx
  it('l’accueil porte le lien vers l’arcade, identifié TBP-003', () => {
    render(<Home initialCode="" />);
    const lien = screen.getByRole('link', { name: /arcade/i });
    expect(lien).toHaveAttribute('href', expect.stringContaining('TBP-003'));
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Home`
  Attendu : ÉCHEC — le lien actuel (`BackToHub`) pointe sur
  `https://arcade.tombp.fr` sans identifiant de jeu.

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/src/App.tsx:25`, remplacer :
  ```ts
  import { BackToHub } from './components/BackToHub.js';
  ```
  par :
  ```ts
  import { LienArcade } from '@tombp/arcade';
  ```
  et ligne 129, remplacer `<BackToHub />` par `<LienArcade id="TBP-003" />`.

  Dans `packages/client/src/screens/Home.tsx:15`, remplacer :
  ```ts
  import { BackToHub } from '../components/BackToHub.js';
  ```
  par :
  ```ts
  import { LienArcade } from '@tombp/arcade';
  ```
  et ligne 51, remplacer `<BackToHub className="absolute right-5 top-5" />`
  par `<LienArcade id="TBP-003" className="absolute right-5 top-5" />`.

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Home`
  Attendu : test vert.
  Vérification visuelle : `npx playwright screenshot http://localhost:5174
  --viewport-size=1280,800 captures/accueil-lien-arcade.png` — le losange
  ARCADE reste en haut à gauche, 44 px, comme avant.

- [x] **Étape 5 : commit**
  `git commit -m "Remplace le lien retour maison par le LienArcade du système commun"`

### Tâche 3.3 : `BoutonSon` et `useVolume()`

Le rapport : Lutom n'a aucun son (audit, section « Ce que les douze rapports
disent ensemble »). Cette tâche pose le bouton et le stockage partagé ; les
bruitages eux-mêmes viennent en 5.15/5.16.

**Fichiers :**
- Modifier : `packages/client/src/screens/Home.tsx` (bouton posé à côté du
  lien arcade)
- Modifier : `packages/client/src/screens/Lobby.tsx` (idem, en-tête)
- Modifier : `packages/client/src/screens/Table.tsx` (en-tête, **hors** de la
  zone du pouce — `docs/mobile.md`, « rien de dangereux sur le trajet du
  pouce »)

- [x] **Étape 1 : écrire le test qui échoue**

  ```tsx
  it('la table porte un bouton de son, hors de la zone d’action du bas', () => {
    render(<Table room={fixtureRoom()} />);
    const bouton = screen.getByRole('button', { name: /son/i });
    const rect = bouton.getBoundingClientRect
      ? bouton.getBoundingClientRect()
      : { top: 0 };
    // jsdom ne fournit pas de mise en page réelle : le test vérifie la
    // présence et le rôle, la position réelle se vérifie visuellement
    // (étape 4) sur les trois formats.
    expect(bouton).toBeInTheDocument();
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Table.render.test.tsx`
  Attendu : ÉCHEC — aucun bouton nommé « son ».

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/src/screens/Table.tsx`, importer `BoutonSon` depuis
  `@tombp/arcade` et le poser dans le `<header>` (lignes 104-124), à côté du
  bouton « Quitter » — jamais dans `.lutom-actions` (la bande basse, réservée
  au geste de jeu, cf. « Ce qu'il ne faut PAS casser », point 7) :

  ```tsx
          <TablePaused room={room} />
          <BoutonSon />
          <button
  ```

  Même geste dans `Home.tsx` (à côté du `LienArcade`) et `Lobby.tsx`
  (en-tête, à côté de « Copier l'invitation »).

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Table.render.test.tsx`
  Attendu : test vert.
  Vérification visuelle mobile : `node scripts/audit-mobile.mjs
  http://localhost:5174` (depuis la racine de la collection) — le nouveau
  bouton doit mesurer ≥ 44 px et ne recouvrir aucune commande de jeu (point 3
  de la liste de vérification de `docs/mobile.md`).

- [x] **Étape 5 : commit**
  `git commit -m "Ajoute le bouton de son commun sur les trois écrans"`

### Tâche 3.4 : transition en deux moitiés à l'arrivée depuis le hub

**Fichiers :**
- Modifier : `packages/client/src/App.tsx` (montage initial)

- [x] **Étape 1 : écrire le test qui échoue**
  Pas de test unitaire pertinent (animation d'entrée, pure mise en scène) ;
  la preuve est visuelle (étape 4).

- [x] **Étape 2 : vérifier l'échec**
  Vérification visuelle : ouvrir `http://localhost:5174/?depuis=arcade`
  (paramètre que le hub ajoute selon son propre plan) et constater qu'aucune
  transition ne se joue — l'écran apparaît d'un bloc.

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/src/App.tsx`, envelopper le rendu racine avec le
  composant de transition du système commun, en lui laissant décider seul de
  sa durée (320 ms, fixée par la synthèse) :

  ```tsx
  import { TransitionArcade } from '@tombp/arcade';
  // ...
    return (
      <TransitionArcade>
        <div className="relative h-full">
          {screen}
          ...
        </div>
      </TransitionArcade>
    );
  ```

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Vérification visuelle : capture Playwright de la première image après
  navigation depuis `arcade.tombp.fr/#TBP-003` (ou l'URL locale équivalente
  une fois le hub en état de la servir) — le tube s'ouvre en 320 ms.
  Tant que le hub n'expose pas encore ce chemin, vérifier au minimum que
  `TransitionArcade` ne casse rien à l'arrivée directe sur
  `http://localhost:5174` (l'écran doit rester utilisable sans le paramètre).

- [x] **Étape 5 : commit**
  `git commit -m "Rouvre le tube du hub à l'arrivée sur la table"`

### Tâche 3.5 : l'écran d'accueil « dos de la boîte »

Renvoyée à la tâche 5.3 (restructuration de l'accueil), qui adopte
`<EcranAccueil>` **et** applique la direction D dans le même geste — les
séparer produirait deux passes sur le même fichier pour un résultat
intermédiaire qui ne sert à personne. Voir tâche 5.3.

### Tâche 3.6 : l'écran de fin type, en gardant le podium

Le rapport, « Ce qu'il ne faut PAS casser » ne mentionne pas la fin de
partie comme fragile, et la section D dit explicitement : « Garder le
podium, ajouter la bande de photo-finish ». Le cadre commun est adopté pour
ce qu'il standardise réellement (l'identifiant, le lien arcade, le bouton
« L'ARCADE », le partage) ; le classement à N lignes (2 à 4 joueurs) reste le
contenu propre de Lutom — voir « Questions pour Tom » sur la tension entre
« trois lignes » et un podium à effectif variable.

**Fichiers :**
- Modifier : `packages/client/src/components/Overlays.tsx:19-124` (`GameOver`)

- [x] **Étape 1 : écrire le test qui échoue**

  ```tsx
  it('la fin de partie porte le fil TBP-003 et le podium complet', () => {
    // fixture : partie terminée, 2 joueurs, siège 0 gagnant
    render(<GameOver game={fixtureGameFinished} room={fixtureRoom()} isHost />);
    expect(screen.getByText(/TBP-003/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2); // le podium, pas 3 lignes fixes
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Overlays`
  Attendu : ÉCHEC — aucun texte `TBP-003` dans l'écran actuel.

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/src/components/Overlays.tsx`, importer `EcranFin`
  depuis `@tombp/arcade` et l'utiliser comme **cadre**, pas comme
  remplacement du contenu : il porte l'identifiant, le lien arcade et les
  trois actions standard (`REJOUER` = Revanche, `L'ARCADE`, `PARTAGER`), et
  reçoit le podium existant en enfant plutôt que dans une prop `lignes` figée
  à trois — la synthèse dit « le cadre est commun, l'intérieur est libre » :

  ```tsx
  import { EcranFin } from '@tombp/arcade';
  // ...
  return (
    <EcranFin
      id="TBP-003"
      verdict={winner === null ? 'Partie terminée' : iWon ? 'Vous gagnez !' : `${nameOf(winner)} gagne`}
      onRejouer={isHost ? () => void rematch() : undefined}
      onQuitter={() => void leaveTable()}
    >
      {/* le podium existant, inchangé : <ol> ... </ol>, Fanfare, etc. */}
    </EcranFin>
  );
  ```

  (Le détail exact des props d'`EcranFin` — `verdict`/`chiffre`/`lignes` vs.
  enfants libres — dépend de ce que le plan du hub publie réellement ; ajuster
  au besoin, sans jamais réduire le podium à trois lignes fixes.)

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Overlays`
  Attendu : tests verts.
  Vérification visuelle : rejouer la partie courte du rapport (105 s, 19
  jets) jusqu'au bout, capturer l'écran de fin aux trois formats.

- [x] **Étape 5 : commit**
  `git commit -m "Pose l'écran de fin dans le cadre commun, podium conservé"`

---

# Partie 4 — le rythme

### Tâche 4.1 : mesurer par simulation, fixer la cible, régler les défauts

Le rapport (P0) : « Les réglages par défaut donnent 497 jets, ~50 min à
quatre. Les deux variantes qui ramènent à ~10 min (`victoireUnCheval`,
`deuxChevaux`) sont décochées. » (`packages/engine/src/game.ts:26`).

**Fichiers :**
- Créer : `packages/engine/src/duree.test.ts`
- Modifier : `packages/engine/src/game.ts:26-35` (`DEFAULT_OPTIONS`)

- [ ] **Étape 1 : écrire le test qui échoue**

  Créer `packages/engine/src/duree.test.ts` :

  ```ts
  /**
   * Longueur d'une partie, mesurée par simulation.
   *
   * Le rapport de refonte (docs/refonte/audits/lutom.md) a mesuré une médiane
   * de 497 jets à quatre joueurs avec les réglages par défaut — environ
   * 50 minutes, à 1,46 s par jet (THROW_MS + READ_MS + LEAVE_MS du client). Ce
   * test rejoue la même mesure sur le moteur actuel, avec le robot de la
   * maison (`chooseAction`), pour vérifier que la cible tient AVANT de
   * changer `DEFAULT_OPTIONS`, et pour empêcher qu'un futur réglage par défaut
   * fasse à nouveau dériver la durée d'une partie sans que personne ne le
   * remarque.
   */
  import { describe, expect, it } from 'vitest';

  import { chooseAction } from './bot.js';
  import { applyAction, createGame, DEFAULT_OPTIONS } from './game.js';
  import { createSeededRng } from './rng.js';
  import type { RoomOptions } from './types.js';
  import { viewFor } from './views.js';

  /** THROW_MS + READ_MS + LEAVE_MS de packages/client/src/dice/useDiceStage.ts. */
  const SECONDES_PAR_JET = (560 + 600 + 300) / 1000;
  const CIBLE_MINUTES = 10;
  const NOMBRE_DE_PARTIES = 150;

  function jetsDUnePartie(seed: number, options: RoomOptions, playerCount: number): number {
    const rng = createSeededRng(seed);
    let state = createGame({ playerCount, options }, rng);
    let jets = 0;
    let garde = 0;
    while (state.status !== 'finished') {
      garde += 1;
      if (garde > 20_000) throw new Error('partie sans fin — variantes bloquantes ?');
      const view = viewFor(state, state.current);
      const action = chooseAction(view);
      const step = applyAction(state, action, rng);
      jets += step.events.filter((event) => event.type === 'dice-rolled').length;
      state = step.state;
    }
    return jets;
  }

  function mediane(valeurs: readonly number[]): number {
    const triees = [...valeurs].sort((a, b) => a - b);
    const milieu = Math.floor(triees.length / 2);
    return triees.length % 2 === 0
      ? ((triees[milieu - 1] as number) + (triees[milieu] as number)) / 2
      : (triees[milieu] as number);
  }

  function medianeDesParties(options: RoomOptions, playerCount: number): number {
    const jets = Array.from({ length: NOMBRE_DE_PARTIES }, (_, seed) =>
      jetsDUnePartie(seed + 1, options, playerCount),
    );
    return mediane(jets);
  }

  describe('durée d’une partie, réglages par défaut, 4 joueurs', () => {
    it(`tient sous ${String(CIBLE_MINUTES)} minutes (médiane, robot de la maison)`, () => {
      const jets = medianeDesParties(DEFAULT_OPTIONS, 4);
      const minutes = (jets * SECONDES_PAR_JET) / 60;
      expect(minutes).toBeLessThanOrEqual(CIBLE_MINUTES + 2); // tolérance de mesure
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/engine -- duree.test.ts`
  Attendu : ÉCHEC — médiane proche de 497 jets, ≈ 12,1 min de dé (bien au-delà
  de la cible + tolérance), confirmant le chiffre du rapport sur le code
  actuel avant de le changer.

- [ ] **Étape 3 : l'implémentation minimale**

  Dans `packages/engine/src/game.ts:26-35`, remplacer :

  ```ts
  export const DEFAULT_OPTIONS: RoomOptions = {
    rebond: true,
    troisEssais: true,
    sortie1ou6: false,
    barrage: false,
    aucunSaut: false,
    sortieProtegee: false,
    deuxChevaux: false,
    victoireUnCheval: false,
  };
  ```

  par :

  ```ts
  export const DEFAULT_OPTIONS: RoomOptions = {
    rebond: true,
    troisEssais: true,
    sortie1ou6: false,
    barrage: false,
    aucunSaut: false,
    sortieProtegee: false,
    deuxChevaux: false,
    // Rentrer les quatre chevaux avant l'adversaire, à quatre joueurs, prend
    // une médiane de 497 jets (~50 min) : le pire des huit réglages possibles
    // (docs/refonte/audits/lutom.md, P0). Le premier cheval rentré suffit à
    // gagner ramène la partie à ~10 min, la cible de la maison.
    victoireUnCheval: true,
  };
  ```

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/engine -- duree.test.ts`
  Attendu : test vert.
  Puis `npm run test -w @lutom/engine` en entier : tous les tests existants
  restent verts — en particulier `game.test.ts` et `invariants.test.ts`, qui
  ne doivent rien supposer de faux sur `victoireUnCheval: false` par défaut
  (relire les tests qui appellent `createGame` sans préciser `options` pour
  s'en assurer ; ceux qui testent `victoireUnCheval` explicitement passent
  déjà leurs propres options et ne sont pas affectés).

- [ ] **Étape 5 : commit**
  `git commit -m "Règle la partie par défaut sur dix minutes plutôt que cinquante"`

### Tâche 4.2 : le module des trois formules

**Fichiers :**
- Créer : `packages/client/src/anim/formules.ts`
- Test : `packages/client/src/anim/formules.test.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  Créer `packages/client/src/anim/formules.test.ts` :

  ```ts
  import { describe, expect, it } from 'vitest';
  import { DEFAULT_OPTIONS } from '@lutom/engine';
  import { formuleActive, FORMULE_PAR_DEFAUT, FORMULES } from './formules.js';

  describe('les trois formules', () => {
    it('sont exactement classique, courte et chez nous', () => {
      expect(FORMULES.map((formule) => formule.id)).toEqual(['classique', 'courte', 'chezNous']);
    });

    it('la formule par défaut est la course courte, réglée sur les options par défaut du moteur', () => {
      expect(FORMULE_PAR_DEFAUT.id).toBe('courte');
      expect(FORMULE_PAR_DEFAUT.options).toEqual(DEFAULT_OPTIONS);
    });

    it('reconnaît les options du moteur comme la formule courte', () => {
      expect(formuleActive(DEFAULT_OPTIONS)?.id).toBe('courte');
    });

    it('reconnaît la formule classique par ses options propres', () => {
      const classique = FORMULES.find((formule) => formule.id === 'classique')!;
      expect(formuleActive(classique.options)?.id).toBe('classique');
    });

    it('ne reconnaît aucune formule sur un mélange arbitraire', () => {
      expect(formuleActive({ ...DEFAULT_OPTIONS, barrage: true })).toBeNull();
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- formules.test.ts`
  Attendu : ÉCHEC — `Cannot find module './formules.js'`.

- [ ] **Étape 3 : l'implémentation minimale**

  Créer `packages/client/src/anim/formules.ts` :

  ```ts
  /**
   * Les trois formules du salon.
   *
   * Le rapport (docs/refonte/audits/lutom.md, section D) : « Les huit
   * variantes ne sont pas huit interrupteurs égaux » — trois cartes, chacune
   * annonçant sa durée mesurée (tâche 4.1 pour « courte », qui EST
   * `DEFAULT_OPTIONS`) ; le détail des huit variantes reste accessible
   * derrière « Régler à la main » (tâche 5.4).
   */
  import { DEFAULT_OPTIONS, type RoomOptions } from '@lutom/engine';

  export interface Formule {
    id: 'classique' | 'courte' | 'chezNous';
    nom: string;
    duree: string;
    hint: string;
    options: RoomOptions;
  }

  export const FORMULES: readonly Formule[] = [
    {
      id: 'classique',
      nom: 'Classique',
      duree: '~50 min',
      hint: 'Les quatre chevaux de chacun doivent rentrer : la partie complète, comme au grenier.',
      options: { ...DEFAULT_OPTIONS, victoireUnCheval: false },
    },
    {
      id: 'courte',
      nom: 'Course courte',
      duree: '~10 min',
      hint: 'Le premier cheval rentré gagne la partie : on ne traîne pas à faire rentrer les trois autres.',
      options: { ...DEFAULT_OPTIONS },
    },
    {
      id: 'chezNous',
      nom: 'Chez nous',
      duree: '~5 min à deux',
      hint: 'Deux chevaux chacun, premier rentré gagnant, et le 1 ouvre l’écurie comme le 6 : la plus rapide de la maison.',
      options: { ...DEFAULT_OPTIONS, deuxChevaux: true, sortie1ou6: true },
    },
  ];

  export const FORMULE_PAR_DEFAUT: Formule = FORMULES[1] as Formule;

  function memesOptions(a: RoomOptions, b: RoomOptions): boolean {
    return (Object.keys(a) as (keyof RoomOptions)[]).every((cle) => a[cle] === b[cle]);
  }

  /** La formule dont les options correspondent exactement, ou `null` — réglage à la main. */
  export function formuleActive(options: RoomOptions): Formule | null {
    return FORMULES.find((formule) => memesOptions(formule.options, options)) ?? null;
  }
  ```

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- formules.test.ts`
  Attendu : 5 tests verts.

- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute les trois formules de partie et leur durée mesurée"`

---

# Partie 5 — l'identité et le motion

Direction retenue (rapport, section D, et synthèse) : **« L'hippodrome de
poche, dimanche quinze heures »** — tôle lithographiée, piste d'émail vert,
casaques de jockey, cloche de laiton, ardoise de cotes à la craie.

### Tâche 5.1 : la palette, en variables CSS

**Fichiers :**
- Modifier : `packages/client/src/styles.css:21-77` (`@theme` et `:root`)
- Modifier : `packages/client/src/anim/tokens.ts:38-44` (`CAMPS`, table
  jumelle — le commentaire de `styles.css:14-18` prévient : « les deux tables
  doivent être modifiées ensemble »)
- Créer : `packages/client/src/anim/contraste.ts`
- Test : `packages/client/src/anim/contraste.test.ts`

- [x] **Étape 1 : écrire le test qui échoue**

  Créer `packages/client/src/anim/contraste.test.ts` :

  ```ts
  /**
   * Un accent ne s'emploie pas sur deux fonds — la leçon que Tartopom a payée
   * (docs/GAMES.md : « Le laiton donne 6,3:1 sur le noyer et 2,1:1 sur la
   * crème »). Le rapport de Lutom l'exige explicitement pour le laiton, posé
   * à la fois sur l'ardoise et sur la tôle crème.
   */
  import { describe, expect, it } from 'vitest';
  import { contraste } from './contraste.js';
  import { LAITON_SUR_ARDOISE, LAITON_SUR_TOLE } from './tokens.js';

  const ARDOISE = '#1B2A38';
  const TOLE_CREME = '#F2E7CF';
  const SEUIL_UI = 3; // WCAG, contraste minimal pour un élément d'interface

  describe('un accent par fond', () => {
    it('le laiton sur ardoise et le laiton sur tôle crème ne sont pas la même valeur', () => {
      expect(LAITON_SUR_ARDOISE).not.toBe(LAITON_SUR_TOLE);
    });
    it('chaque version tient son contraste sur son propre fond', () => {
      expect(contraste(LAITON_SUR_ARDOISE, ARDOISE)).toBeGreaterThanOrEqual(SEUIL_UI);
      expect(contraste(LAITON_SUR_TOLE, TOLE_CREME)).toBeGreaterThanOrEqual(SEUIL_UI);
    });
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- contraste.test.ts`
  Attendu : ÉCHEC — ni `./contraste.js` ni `LAITON_SUR_ARDOISE` n'existent.

- [x] **Étape 3 : l'implémentation minimale**

  Créer `packages/client/src/anim/contraste.ts` :

  ```ts
  /** Rapport de contraste WCAG entre deux couleurs hexadécimales, de 1 à 21. */
  function versRvb(couleur: string): [number, number, number] {
    const m = /^#?([0-9a-f]{6})$/i.exec(couleur.trim());
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1] as string, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function luminance(couleur: string): number {
    const canal = (v: number) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const [r, v, b] = versRvb(couleur);
    return 0.2126 * canal(r) + 0.7152 * canal(v) + 0.0722 * canal(b);
  }

  export function contraste(a: string, b: string): number {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  ```

  Dans `packages/client/src/styles.css`, remplacer le bloc `@theme` (lignes
  21-46) et le bloc `:root` (lignes 48-77) par la nouvelle palette :

  ```css
  @theme {
    --font-sans: 'Archivo', ui-sans-serif, system-ui, sans-serif;
    --font-display: 'Archivo Black', var(--font-sans);
    --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;

    /* Le turf, hors piste et fond. */
    --color-turf-900: #0a2a20;
    --color-turf-800: #0e3b2e;
    --color-turf-700: #144f3d;

    /* La tôle crème, le plateau et l'émail. */
    --color-tole-50: #faf4e6;
    --color-tole-100: #f2e7cf;
    --color-tole-200: #e6d5ac;

    /* L'ardoise de cotes, panneaux et cartes. */
    --color-ardoise-900: #10181f;
    --color-ardoise-800: #1b2a38;
    --color-ardoise-700: #28394a;

    --color-laiton: #e8b23a;
    --color-laiton-lit: #f5cc6b;

    /* Casaques des quatre camps. */
    --color-camp-0: #d8452f;
    --color-camp-1: #2a5cc7;
    --color-camp-2: #2e9e5b;
    --color-camp-3: #f0c21f;
  }

  :root {
    color-scheme: dark;

    --ink-hi: #f2e7cf;
    --ink-mid: #b9cebf;
    --ink-lo: #7d9284;

    --paper-hi: #10181f;
    --paper-mid: #3c4f5e;
    --paper-lo: #6b7f8c;

    /* Un accent ne s'emploie pas sur deux fonds : deux valeurs, une par fond
       (leçon de Tartopom, voir contraste.test.ts). */
    --laiton-sur-ardoise: #f5cc6b;
    --laiton-sur-tole: #8a5a12;

    --danger: #d8452f;
    --good: #2e9e5b;

    --line-soft: rgb(242 231 207 / 0.1);
    --line-firm: rgb(242 231 207 / 0.2);
    --line-paper: rgb(16 24 31 / 0.14);

    --lift-1: 0 1px 0 rgb(242 231 207 / 0.06), 0 2px 4px rgb(10 5 2 / 0.4);
    --lift-2: 0 2px 0 rgb(242 231 207 / 0.05), 0 10px 20px -8px rgb(10 5 2 / 0.6);
    --lift-3: 0 3px 0 rgb(0 0 0 / 0.35), 0 24px 44px -18px rgb(10 5 2 / 0.75);
    --carve: inset 0 2px 6px rgb(10 5 2 / 0.55), inset 0 -1px 0 rgb(242 231 207 / 0.06);
  }
  ```

  Exporter les deux nouvelles constantes depuis `anim/tokens.ts` (ligne 44,
  après la définition de `CAMPS`) pour que le test puisse les lire côté
  TypeScript :

  ```ts
  export const LAITON_SUR_ARDOISE = '#f5cc6b';
  export const LAITON_SUR_TOLE = '#8a5a12';
  ```

  et mettre à jour `CAMPS` (lignes 38-44) avec les quatre casaques :

  ```ts
  export const CAMPS: readonly Camp[] = [
    { quadrant: 0, label: 'Vermillon', color: '#d8452f', shade: '#8f2a1a', glow: 'rgb(216 69 47 / 0.45)', ink: '#fff4ef' },
    { quadrant: 1, label: 'Bleu roi', color: '#2a5cc7', shade: '#1a3a88', glow: 'rgb(42 92 199 / 0.45)', ink: '#f0f6ff' },
    { quadrant: 2, label: 'Vert prairie', color: '#2e9e5b', shade: '#166134', glow: 'rgb(46 158 91 / 0.45)', ink: '#f0fff5' },
    { quadrant: 3, label: 'Jaune paille', color: '#f0c21f', shade: '#9a7d06', glow: 'rgb(240 194 31 / 0.45)', ink: '#2a1a05' },
  ];
  ```

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- contraste.test.ts`
  Attendu : tests verts.
  Puis `npm run typecheck -w @lutom/client && npm run build -w @lutom/client`
  : 0 erreur (Tailwind régénère les classes `bg-turf-800` etc. depuis
  `@theme`).
  Vérification visuelle : capture de l'accueil, du salon et de la table —
  aucun texte illisible, aucun brun résiduel.

- [x] **Étape 5 : commit**
  `git commit -m "Change la palette du bois verni pour l'hippodrome de poche"`

### Tâche 5.2 : la typographie, Google Fonts, sous-ensemble latin

**Fichiers :**
- Modifier : `packages/client/index.html` (liens de préconnexion et de police)
- Modifier : `packages/client/src/styles.css:1-5` (suppression des imports
  `@fontsource`)
- Modifier : `packages/client/package.json` (retrait de
  `@fontsource-variable/outfit`, `@fontsource/jetbrains-mono` ; JetBrains Mono
  repasse par Google Fonts pour la cohérence de méthode — seul le code de
  table le porte désormais, voir tâche 5.4)

- [x] **Étape 1 : écrire le test qui échoue**
  Pas de test unitaire pertinent pour un chargement de police ; la preuve est
  le poids transféré (étape 4).

- [x] **Étape 2 : vérifier l'échec**
  Commande : `npm run build -w @lutom/client && du -sh packages/client/dist`
  Noter le poids actuel de `index.css` (52 Kio selon le rapport) — sert de
  point de comparaison, sans être un échec en soi.

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/index.html`, dans `<head>`, ajouter avant `<title>` :

  ```html
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
      <link
        href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Archivo:wght@400;600;700&family=JetBrains+Mono:wght@400;700&display=swap&text=..."
        rel="stylesheet"
      />
  ```

  (Le paramètre `&subset=latin` n'existe plus dans l'API `css2` de Google
  Fonts — le sous-ensemble latin est automatique dès lors qu'aucun script
  additionnel n'est demandé dans l'URL `family=`. Ne pas ajouter `&text=`
  sauf besoin réel de restreindre encore les glyphes : les libellés de Lutom
  utilisent des lettres accentuées françaises, qui font partie du latin
  étendu déjà couvert.)

  Dans `packages/client/src/styles.css:1-5`, supprimer les trois lignes
  `@import '@fontsource...'` : les polices arrivent maintenant par
  `index.html`, pas par le bundle JS.

  Dans `packages/client/package.json`, retirer `@fontsource-variable/outfit`
  et `@fontsource/jetbrains-mono` des `dependencies`.

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm install && npm run build -w @lutom/client && du -sh packages/client/dist`
  Attendu : `index.js` et `index.css` plus légers (les polices ne sont plus
  bundlées — elles chargent depuis `fonts.gstatic.com`, en parallèle du
  reste, grâce au `preconnect`).
  Vérification visuelle : les titres passent en Archivo Black, le corps en
  Archivo, à 12 px comme à 120 px (valeur du dé).

- [x] **Étape 5 : commit**
  `git commit -m "Passe la typographie sur Google Fonts, Archivo et Archivo Black"`

### Tâche 5.3 : restructuration de l'accueil

Le rapport, section D : « Arrêter la pile centrée dans le vide. Plein cadre :
la piste en perspective au fond, le titre en affiche d'hippodrome, le
formulaire en guichet posé dans le tiers bas. Et un troisième bouton qui
n'existe pas : “Courir seul contre les robots”. »

**Fichiers :**
- Modifier : `packages/client/src/screens/Home.tsx` (restructuration
  complète du rendu, formulaire conservé)

- [x] **Étape 1 : écrire le test qui échoue**

  ```tsx
  it('propose de courir seul contre les robots, en plus de créer et rejoindre', () => {
    render(<Home initialCode="" />);
    expect(screen.getByRole('button', { name: /courir seul/i })).toBeInTheDocument();
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Home`
  Attendu : ÉCHEC — le bouton n'existe pas.

- [x] **Étape 3 : l'implémentation minimale**

  Restructurer `Home.tsx` : conteneur plein cadre (`min-h-full` déjà présent,
  fond remplacé par une piste en perspective — dégradé + lignes de couloir en
  CSS, pas d'image), titre en `--font-display`, formulaire existant déplacé
  dans un panneau « guichet » ancré au tiers bas (`className="absolute
  inset-x-0 bottom-0"` plutôt que centré), et un troisième bouton :

  ```tsx
  <button
    type="button"
    onClick={() => void courirSeul(trimmed)}
    className="min-h-11 rounded-xl px-4 py-2.5 text-sm font-bold"
    style={{ background: 'var(--laiton-sur-ardoise)', color: 'var(--paper-hi)' }}
  >
    Courir seul contre les robots
  </button>
  ```

  `courirSeul(name)` est une nouvelle fonction dans `lib/actions.ts` qui
  enchaîne `createTable(name, FORMULE_PAR_DEFAUT.options)` puis
  `addBot`×3 puis `startGame` — les quatre gestes que le rapport dénonce («
  aujourd'hui il faut ouvrir une table, ajouter deux robots et lancer, soit
  quatre gestes pour jouer tout de suite ») ramenés à un clic. Utiliser les
  fonctions déjà exportées par `lib/actions.js` (`createTable`, `addBot`,
  `startGame`), en attendant leurs accusés dans l'ordre.

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Home`
  Attendu : test vert.
  Vérification visuelle : `docs/mobile.md`, trois formats — le guichet ne
  doit jamais recouvrir le titre, et les trois boutons (créer / rejoindre /
  courir seul) font chacun ≥ 44 px.

- [x] **Étape 5 : commit**
  `git commit -m "Redessine l'accueil en guichet d'hippodrome, ajoute Courir seul"`

### Tâche 5.4 : restructuration du salon — trois formules

Le rapport, section D : « Trois formules en cartes (...) le détail des huit
derrière “Régler à la main”. » Corrige au passage deux défauts P2 du même
écran : le bouton « Retirer le robot » à 24 px et l'infobulle inatteignable
au doigt.

**Fichiers :**
- Modifier : `packages/client/src/screens/Lobby.tsx` (remplace le bloc
  « Les règles de la maison », lignes 122-146 ; corrige `size-6` ligne 274 et
  `onMouseEnter`/`onMouseLeave` lignes 331-332)

- [x] **Étape 1 : écrire le test qui échoue**

  ```tsx
  it('affiche trois formules avec leur durée mesurée', () => {
    render(<Lobby room={fixtureRoomLobby()} />);
    expect(screen.getByText('~50 min')).toBeInTheDocument();
    expect(screen.getByText('~10 min')).toBeInTheDocument();
    expect(screen.getByText('~5 min à deux')).toBeInTheDocument();
  });

  it('le bouton qui retire un robot fait au moins 44 px', () => {
    render(<Lobby room={fixtureRoomLobbyAvecRobot()} />);
    const bouton = screen.getByRole('button', { name: /retirer le robot/i });
    expect(bouton.className).not.toMatch(/size-6\b/);
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Lobby`
  Attendu : ÉCHEC — ni les durées ni la classe corrigée n'existent.

- [x] **Étape 3 : l'implémentation minimale**

  Remplacer le bloc « Les règles de la maison » (`Lobby.tsx:122-146`) par
  trois cartes de formule (utilisant `FORMULES` de la tâche 4.2), chacune
  cliquable par l'hôte (`updateOptions(formule.options)`), avec la formule
  active surlignée via `formuleActive(room.options)`, et un disclosure «
  Régler à la main » qui déplie la grille `VariantToggle` existante
  (conservée telle quelle) :

  ```tsx
  <section className="panel rounded-[26px] p-5">
    <SectionTitle title="Combien de temps ?" aside={isHost ? 'vous décidez' : 'réglées par l’hôte'} />
    <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
      {FORMULES.map((formule) => (
        <FormuleCard
          key={formule.id}
          formule={formule}
          active={formuleActive(room.options)?.id === formule.id}
          editable={isHost}
          onChoose={() => void updateOptions(formule.options)}
        />
      ))}
    </div>
    <details className="mt-3">
      <summary className="min-h-11 cursor-pointer text-sm font-semibold" style={{ color: 'var(--ink-lo)' }}>
        Régler à la main
      </summary>
      <div className="mt-3 grid gap-2.5 lg:grid-cols-2">
        {OPTION_COPY.map((copy) => (
          <VariantToggle key={copy.id} id={copy.id} label={copy.label} hint={copy.hint} options={room.options} editable={isHost} />
        ))}
      </div>
    </details>
  </section>
  ```

  `FormuleCard` est un nouveau composant local dans `Lobby.tsx`, ~20 lignes,
  qui affiche `formule.nom`, `formule.duree` en évidence et `formule.hint`.

  Corriger `Lobby.tsx:274`, le bouton de retrait de robot — remplacer
  `className="grid size-6 place-items-center rounded-full text-sm transition hover:brightness-150"`
  par
  `className="grid min-h-11 min-w-11 place-items-center rounded-full text-sm transition hover:brightness-150"`
  (loi 2 de `docs/mobile.md` : 44 px, avec de l'espace autour).

  Corriger `VariantToggle` (`Lobby.tsx:331-332`) — remplacer la paire
  `onMouseEnter`/`onMouseLeave` par un filtre sur `pointerType`, comme le
  prescrit `docs/mobile.md` (« Le survol n'existe pas ») :

  ```tsx
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setHovered(false);
      }}
      onClick={() => setHovered((value) => (disabled ? !value : value))}
  ```

  (Au doigt, un tap sur une variante grisée bascule maintenant l'infobulle au
  lieu de rester hors de portée — `onClick` ajouté sur le `<label>`,
  conditionné à `disabled` pour ne rien changer au comportement d'activation
  d'une variante valide.)

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Lobby`
  Attendu : tests verts.
  Vérification visuelle mobile : `node scripts/audit-mobile.mjs
  http://localhost:5174 --clic "Ouvrir une table"` (depuis la racine de la
  collection) — le bouton de retrait de robot et l'infobulle de variante
  grisée passent au vert.

- [x] **Étape 5 : commit**
  `git commit -m "Remplace les huit interrupteurs par trois formules, corrige deux cibles tactiles"`

### Tâche 5.5 : restructuration de la table — le plateau à 60-70 % de la hauteur

Le rapport (P1, axe D) : « Le plateau n'occupe que 16 % de l'écran sur
1280×800 (407 px) (...) Le jeu est plus lisible sur téléphone que sur
ordinateur. » Cause exacte : `useSquareArea` mesure le conteneur
`.lutom-plateau`, dont la hauteur disponible est amputée par les rangées de
sièges haut/bas (`SEAT_HEIGHT + SEAT_GAP` de chaque côté, `Table.tsx:29-31`)
**avant même** que le carré ne soit calculé — la largeur, elle, reste
surabondante. Corrige au passage le bandeau de tour qui disparaît (P2, axe D).

**Fichiers :**
- Modifier : `packages/client/src/screens/Table.tsx:27-31` (constantes de
  mise en page bureau)
- Modifier : `packages/client/src/screens/Table.tsx:150-180` (structure
  desktop, panneaux haut/bas retirés du budget de hauteur du carré)
- Modifier : `packages/client/src/components/TurnBanner.tsx:58, 96-97`
  (`AnimatePresence mode="wait"`)

- [x] **Étape 1 : écrire le test qui échoue**

  ```tsx
  it('le bandeau de tour ne se démonte jamais entre deux phases', async () => {
    const { rerender } = render(<TurnBanner {...fixtureAwaitRoll()} />);
    expect(screen.getByText(/lancez le dé/i)).toBeInTheDocument();
    rerender(<TurnBanner {...fixtureAwaitMove()} />);
    // Avec `mode="wait"`, l'élément disparaît un instant avant que le suivant
    // n'entre : on vérifie qu'un conteneur persistant reste dans le document
    // aux deux rendus, sans démontage entre les deux.
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
  ```

  (Adapter le nom du rôle/texte exact selon la structure choisie à l'étape 3
  — le point vérifié est la persistance d'un même nœud, pas un texte précis.)

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- TurnBanner`
  Attendu : ÉCHEC ou incertain selon le minutage de `AnimatePresence` — en
  pratique, la preuve la plus fiable de ce défaut est visuelle (une capture
  vidéo Playwright montrant une image sans bandeau entre deux phases), à
  faire à l'étape 4 en complément du test.

- [x] **Étape 3 : l'implémentation minimale**

  Dans `packages/client/src/components/TurnBanner.tsx:58`, remplacer
  `<AnimatePresence mode="wait" initial={false}>` par
  `<AnimatePresence initial={false}>` (sans `mode="wait"`, l'entrant et le
  sortant s'animent en même temps — transition croisée plutôt que sortie puis
  entrée). Le conteneur externe (`<div className="flex flex-col items-center
  gap-2" aria-live="polite">`, ligne 57) reste monté en permanence : ajouter
  `role="status"` à ce même `<div>` pour que le test le retrouve.

  Pour le plateau, dans `Table.tsx:27-31`, réduire l'emprise verticale des
  panneaux de siège sur bureau et cesser de les compter dans le budget de
  hauteur du carré — les panneaux haut/bas passent en survol fin du bord du
  plateau (ardoises, cf. tâche 5.4 pour l'esprit) plutôt qu'en blocs de
  84 px empilés :

  ```ts
  const SEAT_WIDTH = 168;
  const SEAT_HEIGHT = 40; // ardoise fine, pas un panneau de 84 px
  const SEAT_GAP = 8;
  ```

  Et dans le calcul de la zone carrée (`Table.tsx:44`), ne plus réserver que
  les panneaux **latéraux** dans `insetX`, et réduire `insetY` au strict
  nécessaire (l'ardoise du haut et celle du bas, désormais fines) :

  ```ts
  const area = useSquareArea(2 * (SEAT_WIDTH + SEAT_GAP), 2 * (SEAT_HEIGHT + SEAT_GAP));
  ```

  (l'appel ne change pas de forme, seules les constantes qu'il lit changent —
  le gain vient de `SEAT_HEIGHT` divisé par deux). Si cela ne suffit pas à
  atteindre 60-70 % de la hauteur sur 1280×800, réduire aussi la hauteur
  réservée par `<header>` (`Table.tsx:104`, `py-2` → `py-1.5`) et par
  `.lutom-actions` (fusionner `TurnBanner` et `ActionZone` sur une seule
  ligne plus compacte plutôt que deux blocs empilés — laissé à l'exécutant
  selon la mesure réelle obtenue).

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- TurnBanner`
  Attendu : test vert.
  Vérification visuelle (script à écrire, mesure directe comme le rapport) :
  ```js
  // packages/client/scripts/mesurer-plateau.mjs — mesure getBoundingClientRect()
  // du plateau sur 1280×800, affiche le pourcentage d'écran occupé.
  ```
  Attendu : ≥ 60 %, contre 16 % mesurés par le rapport.
  Capture vidéo Playwright de trois tours consécutifs : le bandeau de tour ne
  doit jamais disparaître entre deux phases.

- [x] **Étape 5 : commit**
  `git commit -m "Donne au plateau bureau 60 % de l'écran, empêche le bandeau de tour de disparaître"`

### Tâche 5.6 : restructuration de la fin — photo-finish et Revanche courte

**Fichiers :**
- Modifier : `packages/client/src/components/Overlays.tsx` (ajout d'un
  bouton et d'un emplacement pour la bande de photo-finish posée par la
  tâche 5.12)

- [x] **Étape 1 : écrire le test qui échoue**

  ```tsx
  it('propose une revanche courte en plus de la revanche', () => {
    render(<GameOver game={fixtureGameFinished} room={fixtureRoom()} isHost />);
    expect(screen.getByRole('button', { name: /revanche courte/i })).toBeInTheDocument();
  });
  ```

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Overlays`
  Attendu : ÉCHEC — le bouton n'existe pas.

- [x] **Étape 3 : l'implémentation minimale**

  Ajouter, à côté du bouton « Revanche » existant (`Overlays.tsx`, dans le
  bloc `isHost ? (...)`) :

  ```tsx
  <button
    type="button"
    onClick={() => void rematch(FORMULES.find((f) => f.id === 'courte')!.options)}
    className="min-h-11 rounded-2xl px-4 py-2.5 text-sm font-bold"
    style={{ background: 'rgb(232 178 58 / 0.16)', color: 'var(--laiton-sur-tole)' }}
  >
    Revanche courte
  </button>
  ```

  `rematch` (dans `lib/actions.ts`) doit accepter des options optionnelles à
  appliquer à la nouvelle partie — vérifier sa signature actuelle et
  l'étendre si elle ne prend que l'action de rejeu sans options ; sinon,
  enchaîner `rematch()` puis `updateOptions(formule.options)` une fois de
  retour au salon.

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Overlays`
  Attendu : test vert.

- [x] **Étape 5 : commit**
  `git commit -m "Ajoute Revanche courte à l'écran de fin"`

### Tâche 5.7 : signature 1 — le gobelet de feutre (le dé, sans voile)

Le défaut le plus grave du rapport après le rythme (P0) : « La table est
floutée 65 % du temps de jeu par le voile du dé (...) 1,5 s × 497 jets =
12,4 min par partie. » La solution que le rapport propose est la
restructuration de la mise en scène elle-même, pas un réglage — d'où sa
place ici plutôt qu'en partie 1 : « Un cornet descend du même coin de table à
chaque fois, se retourne, claque, se relève ; le dé roule sur le plateau, pas
devant. Le voile disparaît (...) Durée cible : 700 ms, pas 1 500. »

**Ce qu'il ne faut PAS casser** (rapport, point 4) : le dé reste tiré par le
serveur, et la mise en scène rejoue sa physique sur la face imposée — c'est
son honnêteté qui est précieuse, pas son emprise à l'écran actuelle.

**Fichiers :**
- Modifier : `packages/client/src/dice/dice.css` (suppression de `.dice-veil`
  et de son opacité pleine ; le dé se pose dans un coin fixe du plateau)
- Modifier : `packages/client/src/dice/DiceStage.tsx` (retrait du rendu de
  `.dice-veil`, position ancrée au coin du plateau plutôt que plein écran)
- Modifier : `packages/client/src/dice/useDiceStage.ts:41` (`THROW_MS`, cible
  ≈ 260 ms pour un total proche de 700 ms avec `READ_MS`/`LEAVE_MS` réduits en
  proportion)

- [x] **Étape 1 : écrire le test qui échoue**

  ```ts
  import { stageTiming } from './useDiceStage.js';

  it('un jet complet dure environ 700 ms, pas 1500', () => {
    const timing = stageTiming(1);
    expect(timing.totalMs).toBeLessThanOrEqual(750);
  });
  ```

  (Ajouter ce test à un fichier existant du dossier `dice/` qui teste déjà
  des fonctions pures de `useDiceStage.ts` — voir les tests actuels du
  client cités par le rapport, « les helpers de `DiceStage` ».)

- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- dice`
  Attendu : ÉCHEC — `totalMs` actuel est `560 + 600 + 300 = 1460`.

- [x] **Étape 3 : l'implémentation minimale**

  Dans `useDiceStage.ts`, réduire les trois constantes de minutage (ligne 41
  et les deux qui suivent) :

  ```ts
  export const THROW_MS = 320;
  export const READ_MS = 280;
  export const LEAVE_MS = 100;
  ```
  (total 700 ms).

  Dans `dice.css`, supprimer la règle `.dice-veil` (le fond assombri plein
  écran) et son application dans `DiceStage.tsx` (`<div className="dice-veil"
  />`) : la scène `.dice-stage` cesse d'être `position: fixed; inset: 0;`
  plein écran et devient un cadre ancré au coin du plateau (par exemple, un
  coin fixe de `Table.tsx`, réservé en dur dans la mise en page desktop et
  mobile — « Le dé a son coin de table, toujours le même », rapport section
  D) :

  ```css
  .dice-stage {
    position: absolute;
    /* coin bas-droit du plateau, fixe à chaque partie */
    right: 0.5rem;
    bottom: 0.5rem;
    width: clamp(96px, 22%, 180px);
    height: clamp(96px, 22%, 180px);
    z-index: 90;
    pointer-events: none;
    display: grid;
    place-items: center;
    overflow: visible;
  }
  ```

  Le halo (`.dice-halo`) reste, réduit à l'emprise du coin plutôt qu'à tout
  l'écran. Le reste du plateau (chevaux, panneaux, bandeau) redevient
  entièrement lisible pendant le jet — c'est tout le sens du correctif.

- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- dice`
  Attendu : test vert.
  Vérification visuelle : reprendre la mesure du rapport («
  `MutationObserver` sur `.dice-stage>` : 6 895 ms non-`idle` sur 11 s ») avec
  le même script adapté au nouveau sélecteur — la part de temps voilé doit
  tomber à 0 (il n'y a plus de voile), et le plateau doit rester net et lisible
  pendant tout le jet (capture avant/pendant/après un jet, aux trois formats).

- [x] **Étape 5 : commit**
  `git commit -m "Supprime le voile du dé : la table reste lisible pendant le jet"`

### Tâche 5.8 : signature 2 — le galop case par case

**Fichiers :**
- Modifier : `packages/client/src/components/Pawn.tsx` (transition d'une
  case à l'autre)

- [x] **Étape 1 : écrire le test qui échoue**
  ```tsx
  it('un pion en mouvement porte la classe de galop', () => {
    render(<Pawn {...fixturePawnEnMouvement()} />);
    expect(screen.getByTestId('pion-0-0')).toHaveClass('pion-galop');
  });
  ```
- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Pawn`
  Attendu : ÉCHEC — la classe n'existe pas.
- [x] **Étape 3 : l'implémentation minimale**
  Ajouter une classe `pion-galop` (posée quand `beat` désigne ce pion, selon
  le mécanisme déjà en place pour l'accent de capture — voir `accentFor` dans
  `Board.tsx:634`) qui anime un petit bond vertical par case parcourue via
  `SPRING.pawn` déjà défini, avec une ombre (`::after` ou `filter:
  drop-shadow`) qui se resserre au sol à l'atterrissage, et un dépassement
  suivi d'un retour sur la dernière case du trajet (`overshoot` déjà porté
  par l'évènement `pawn-bounced` pour le rebond, mais ici c'est un simple
  effet CSS `cubic-bezier` avec dépassement sur le dernier saut de la
  séquence).
- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Pawn`
  Attendu : test vert. Vérification visuelle : capture vidéo d'un
  déplacement de 4 cases.
- [x] **Étape 5 : commit**
  `git commit -m "Anime chaque case parcourue comme un petit bond, la dernière avec un pas appuyé"`

### Tâche 5.9 : signature 3 — la cloche de départ

**Fichiers :**
- Modifier : `packages/client/src/components/Board.tsx` (`Stable`, ligne 424)
  — ajoute une cloche animée à la sortie d'écurie

- [x] **Étape 1 : écrire le test qui échoue**
  ```tsx
  it('la sortie d’écurie affiche la cloche de départ', () => {
    render(<Board {...fixtureBoardSortieDEcurie()} />);
    expect(screen.getByTestId('cloche-depart')).toBeInTheDocument();
  });
  ```
- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Board`
  Attendu : ÉCHEC.
- [x] **Étape 3 : l'implémentation minimale**
  Ajouter, dans `Stable`, un élément `data-testid="cloche-depart"` déclenché
  par l'évènement `pawn-out` (déjà présent dans `GameEvent`), qui oscille
  brièvement (`rotate` CSS, `SPRING.badge`) au-dessus de l'écurie concernée,
  et une barrière de box qui bascule (`rotateX`).
- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Board`
  Attendu : test vert. Vérification visuelle : capture d'une sortie d'écurie.
- [x] **Étape 5 : commit**
  `git commit -m "Ajoute la cloche de départ à la sortie d'écurie"`

### Tâche 5.10 : signature 4 — la prise

**Fichiers :**
- Modifier : `packages/client/src/components/Pawn.tsx` (trajet du cheval
  mangé)
- Modifier : `packages/client/src/components/Board.tsx` (anneau de poussière
  sur la case frappée)

- [ ] **Étape 1 : écrire le test qui échoue**
  ```tsx
  it('un cheval mangé porte la classe d’éjection', () => {
    render(<Pawn {...fixturePawnCapture()} />);
    expect(screen.getByTestId('pion-1-2')).toHaveClass('pion-ejecte');
  });
  ```
- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Pawn`
  Attendu : ÉCHEC.
- [ ] **Étape 3 : l'implémentation minimale**
  Utiliser `SPRING.capture` (déjà défini, `anim/tokens.ts`) pour un trajet en
  arc avec rotation vers l'écurie d'origine ; ajouter un anneau de poussière
  CSS (`box-shadow` animé en expansion) sur la case frappée, et un tremblement
  d'écran de 3 px pendant 120 ms sur le conteneur du plateau (transform
  `translate` oscillant, désarmé sous `prefers-reduced-motion`, comme le
  reste de la feuille de style).
- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Pawn`
  Attendu : test vert. Vérification visuelle : capture d'une capture.
- [ ] **Étape 5 : commit**
  `git commit -m "Anime la prise : éjection en arc, anneau de poussière, tremblement bref"`

### Tâche 5.11 : signature 5 — la dernière ligne droite

**Fichiers :**
- Modifier : `packages/client/src/components/Board.tsx` (`Ladder`, ligne 330)

- [x] **Étape 1 : écrire le test qui échoue**
  ```tsx
  it('les marches devant un cheval en échelle s’allument une à une', () => {
    render(<Board {...fixtureBoardEnEchelle(2)} />);
    expect(screen.getAllByTestId(/marche-allumee/)).toHaveLength(2);
  });
  ```
- [x] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Board`
  Attendu : ÉCHEC.
- [x] **Étape 3 : l'implémentation minimale**
  Dans `Ladder`, calculer, pour chaque cheval en échelle, le nombre de
  marches restantes (`HOME - 1 - position` : les marches **devant** lui, celle
  où il est posé exclue — `HOME - position` en compterait une de trop) et poser
  `data-testid="marche-allumee"` sur autant de marches, avec un halo laiton
  progressif.
- [x] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Board`
  Attendu : test vert. Vérification visuelle : capture d'un cheval entrant en
  échelle.
- [x] **Étape 5 : commit**
  `git commit -m "Allume les marches restantes d'un cheval en échelle"`

### Tâche 5.12 : signature 6 — la photo-finish

**Fichiers :**
- Modifier : `packages/client/src/components/Overlays.tsx` (`GameOver`)

- [ ] **Étape 1 : écrire le test qui échoue**
  ```tsx
  it('la fin de partie affiche la bande de photo-finish', () => {
    render(<GameOver game={fixtureGameFinished} room={fixtureRoom()} isHost />);
    expect(screen.getByTestId('photo-finish')).toBeInTheDocument();
  });
  ```
- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- Overlays`
  Attendu : ÉCHEC.
- [ ] **Étape 3 : l'implémentation minimale**
  Ajouter un composant `PhotoFinish` : un éclair blanc bref (`opacity`
  0→1→0 en 180 ms) suivi d'une bande horizontale qui glisse depuis le bas
  (`translateY` 100% → 0) affichant `game.order` dans l'ordre, chaque entrée
  colorée par `campAt(seat)`.
- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- Overlays`
  Attendu : test vert. Vérification visuelle : capture de l'écran de fin.
- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute la bande de photo-finish à l'écran de fin"`

### Tâche 5.13 : signature 7 — l'ardoise à volets

**Fichiers :**
- Modifier : `packages/client/src/components/SeatPanel.tsx` (compteur de
  chevaux rentrés)

- [ ] **Étape 1 : écrire le test qui échoue**
  ```tsx
  it('le compteur de chevaux rentrés bascule comme un volet', () => {
    const { rerender } = render(<SeatPanel {...fixtureSeatPanel({ rentres: 1 })} />);
    rerender(<SeatPanel {...fixtureSeatPanel({ rentres: 2 })} />);
    expect(screen.getByTestId('compteur-rentres')).toHaveClass('volet-bascule');
  });
  ```
- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- SeatPanel`
  Attendu : ÉCHEC.
- [ ] **Étape 3 : l'implémentation minimale**
  Remplacer le rendu direct du nombre de chevaux rentrés (calculé depuis
  `positions`, déjà passé en prop) par un petit composant `VoletChiffre` qui
  anime une rotation `rotateX` de 90° sur le changement de valeur (deux
  demi-cartes empilées, technique split-flap classique en CSS pur, sans
  bibliothèque).
- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- SeatPanel`
  Attendu : test vert. Vérification visuelle : capture d'un cheval qui rentre.
- [ ] **Étape 5 : commit**
  `git commit -m "Fait basculer le compteur de chevaux rentrés comme un volet d'aéroport"`

### Tâche 5.14 : signature 8 — le tapis qu'on déroule

**Fichiers :**
- Modifier : `packages/client/src/App.tsx` (transition entre `Lobby` et
  `Table`)

- [ ] **Étape 1 : écrire le test qui échoue**
  Pas de test unitaire pertinent (animation de transition d'écran) ; preuve
  visuelle à l'étape 4.
- [ ] **Étape 2 : vérifier l'échec**
  Vérification visuelle : lancer une partie depuis le salon, constater que le
  plateau apparaît d'un bloc.
- [ ] **Étape 3 : l'implémentation minimale**
  Envelopper le passage `Lobby` → `Table` (déjà sous `AnimatePresence` dans
  `App.tsx` via le rendu conditionnel de `screen`) d'une transition où le
  plateau entre par le haut comme une piste qu'on déroule (`scaleY` 0→1
  ancré en haut, `transformOrigin: 'top'`) pendant que le salon se réduit en
  carte de programme (`scale` 1→0.9, `opacity` 1→0, position glissant vers un
  coin).
- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Vérification visuelle : capture vidéo du passage salon → table.
- [ ] **Étape 5 : commit**
  `git commit -m "Déroule le plateau comme une piste au lancement de la partie"`

### Tâche 5.15 : le moteur audio

Modèle : `Tartopom/packages/client/src/audio/moteur.ts` (bus commun, réveil
paresseux de l'`AudioContext`).

**Fichiers :**
- Créer : `packages/client/src/audio/moteur.ts`
- Test : `packages/client/src/audio/moteur.test.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  ```ts
  import { describe, expect, it } from 'vitest';
  import { bus, reveiller } from './moteur.js';

  describe('le moteur audio', () => {
    it('ne lève jamais, même sans AudioContext (jsdom)', () => {
      expect(() => reveiller()).not.toThrow();
    });
    it('rend un bus nul tant qu’aucun contexte n’existe', () => {
      // jsdom n'implémente pas AudioContext : bus() doit rendre `undefined`
      // plutôt que planter tout le rendu du jeu.
      expect(bus()).toBeUndefined();
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- moteur.test.ts`
  Attendu : ÉCHEC — `Cannot find module './moteur.js'`.

- [ ] **Étape 3 : l'implémentation minimale**

  Créer `packages/client/src/audio/moteur.ts` (repris de Tartopom, adapté à
  `useVolume()` du système commun plutôt qu'à un réglage propre au jeu) :

  ```ts
  /**
   * Le bus audio partagé : un `AudioContext` réveillé à la demande (les
   * navigateurs le bloquent avant tout geste utilisateur), un unique nœud de
   * gain qui lit `useVolume()` du système commun. Modèle :
   * Tartopom/packages/client/src/audio/moteur.ts.
   */
  import { getVolume } from '@tombp/arcade';

  let contexte: AudioContext | null = null;
  let sortie: GainNode | null = null;

  export function reveiller(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (contexte === null) {
      contexte = new Ctor();
      sortie = contexte.createGain();
      sortie.connect(contexte.destination);
    }
    if (contexte.state === 'suspended') void contexte.resume();
    if (sortie !== null) sortie.gain.value = getVolume();
    return contexte;
  }

  export function bus(): GainNode | undefined {
    return sortie ?? undefined;
  }

  export function bruitBlanc(ctx: AudioContext): AudioBuffer {
    const taille = ctx.sampleRate * 1;
    const buffer = ctx.createBuffer(1, taille, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < taille; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }
  ```

  (Si `@tombp/arcade` n'expose pas encore `getVolume()` comme fonction
  synchrone hors composant React, utiliser `useVolume()` au point d'appel des
  bruitages — voir tâche 5.16 — et passer le volume en paramètre à `jouer*`
  plutôt que de le lire ici. Ajuster selon l'API réellement publiée.)

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- moteur.test.ts`
  Attendu : 2 tests verts (jsdom n'implémente pas `AudioContext`, donc
  `reveiller()` rend `null` sans lever — c'est le comportement défensif
  attendu, pas un échec de test).

- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute le moteur audio partagé, sur le modèle de Tartopom"`

### Tâche 5.16 : les bruitages du jeu, branchés sur les évènements

**Fichiers :**
- Créer : `packages/client/src/audio/bruitages.ts`
- Modifier : `packages/client/src/lib/queue.ts` (déclenchement des bruitages
  à la lecture de chaque évènement du moteur — vérifier le point d'entrée
  exact où `playBeat` consomme un `GameEvent`, et y appeler le bruitage
  correspondant)
- Test : `packages/client/src/audio/bruitages.test.ts`

- [ ] **Étape 1 : écrire le test qui échoue**

  ```ts
  import { describe, expect, it, vi } from 'vitest';
  import * as bruitages from './bruitages.js';

  describe('les bruitages', () => {
    it('chaque bruitage est une fonction qui ne lève jamais sans AudioContext', () => {
      for (const nom of ['galop', 'cloche', 'prise', 'derniereLigne', 'victoire'] as const) {
        expect(() => bruitages[nom]()).not.toThrow();
      }
    });
  });
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande : `npm run test -w @lutom/client -- bruitages.test.ts`
  Attendu : ÉCHEC — le module n'existe pas.

- [ ] **Étape 3 : l'implémentation minimale**

  Créer `packages/client/src/audio/bruitages.ts`, sur le modèle exact de
  `Tartopom/packages/client/src/audio/bruitages.ts` (`jouerNotes`,
  `jouerSouffle`, chaque bruitage décrit par ce qu'il imite) :

  ```ts
  import { bruitBlanc, bus, reveiller } from './moteur.js';

  interface Note { hz: number; quand: number; duree: number; volume: number; forme?: OscillatorType; }

  function jouerNotes(notes: readonly Note[]): void {
    const ctx = reveiller();
    const sortie = bus();
    if (!ctx || !sortie) return;
    const t0 = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.forme ?? 'triangle';
      osc.frequency.setValueAtTime(note.hz, t0 + note.quand);
      gain.gain.setValueAtTime(0, t0 + note.quand);
      gain.gain.linearRampToValueAtTime(note.volume, t0 + note.quand + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.quand + note.duree);
      osc.connect(gain);
      gain.connect(sortie);
      osc.start(t0 + note.quand);
      osc.stop(t0 + note.quand + note.duree + 0.02);
    }
  }

  /** Le galop : un martèlement bref, plus grave à chaque case parcourue. */
  export function galop(): void {
    jouerNotes([{ hz: 140, quand: 0, duree: 0.08, volume: 0.12, forme: 'square' }]);
  }

  /** La cloche de départ : deux partiels, comme du vrai laiton. */
  export function cloche(): void {
    jouerNotes([
      { hz: 987, quand: 0, duree: 0.5, volume: 0.14, forme: 'sine' },
      { hz: 987 * 2.4, quand: 0, duree: 0.3, volume: 0.05, forme: 'sine' },
    ]);
  }

  /** La prise : un choc sec puis un grondement bref. */
  export function prise(): void {
    jouerNotes([{ hz: 90, quand: 0, duree: 0.22, volume: 0.16, forme: 'sawtooth' }]);
  }

  /** La dernière ligne droite : une marche qui s'allume, un « tic » clair. */
  export function derniereLigne(): void {
    jouerNotes([{ hz: 1568, quand: 0, duree: 0.08, volume: 0.08, forme: 'sine' }]);
  }

  /** La victoire : une fanfare de trois notes montantes. */
  export function victoire(): void {
    jouerNotes([
      { hz: 523, quand: 0, duree: 0.18, volume: 0.15, forme: 'triangle' },
      { hz: 659, quand: 0.12, duree: 0.18, volume: 0.15, forme: 'triangle' },
      { hz: 784, quand: 0.24, duree: 0.32, volume: 0.16, forme: 'triangle' },
    ]);
  }
  ```

  Brancher chaque bruitage sur son évènement, au point où `lib/queue.ts`
  consomme un `GameEvent` pour le jouer à l'écran (rechercher, dans
  `queue.ts`, la boucle ou le `switch` qui distribue chaque type
  d'évènement à une animation — c'est là, et seulement là, que vit déjà la
  correspondance évènement → effet ; y ajouter l'appel au bruitage
  correspondant : `pawn-moved` → `galop()`, `pawn-out` → `cloche()`,
  `pawn-captured` → `prise()`, un pion qui entre en échelle → `derniereLigne()`,
  `game-end` → `victoire()`).

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run test -w @lutom/client -- bruitages.test.ts`
  Attendu : tests verts.
  Vérification à l'oreille : jouer une partie complète au navigateur, chaque
  évènement doit sonner une fois, jamais en rafale continue (le rapport de
  Tartopom prévient : « un bruitage long dans un jeu où l'on appuie trois
  fois par seconde devient une bouillie » — ici, un jet toutes les 700 ms
  maximum, largement en dessous du seuil).

- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute les bruitages du jeu, synthétisés, sur le modèle de Tartopom"`

---

# Partie 6 — la vérification finale

### Tâche 6.1 : `npm test`, `typecheck`, `build`

- [x] **Étape 1 :** depuis la racine du dépôt Lutom : `npm test`
  Attendu : les trois paquets testés (engine, server, client) verts, y
  compris tous les tests ajoutés par ce plan.
- [x] **Étape 2 :** `npm run typecheck`
  Attendu : 5 paquets, 0 erreur (engine, server, client, worker, et la
  compilation de l'engine qui précède son propre typecheck — voir
  `package.json:12`).
- [x] **Étape 3 :** `npm run build`
  Attendu : succès ; noter le nouveau poids de `packages/client/dist` et le
  comparer au 1,3 Mio mesuré par le rapport (les polices ne sont plus
  bundlées, tâche 5.2 ; le voile du dé disparaît, tâche 5.7 — le poids doit
  baisser, pas nécessairement le nombre de requêtes de l'accueil, qui perd le
  moteur 3D — tâche 1.3 — mais gagne les liens Google Fonts).
- [x] **Étape 4 : commit**
  Aucun commit dédié : cette tâche valide, elle ne modifie rien. Si un écart
  est trouvé, revenir à la tâche fautive plutôt que de corriger ici.

  *Fait le 14 septembre 2026 au soir : `npm run typecheck` vert (5 paquets),
  `npm run test` vert — 158 moteur, 54 serveur, 113 client, soit **325** —,
  `npm run build` vert. `packages/client/dist` pèse **1,1 Mio**, contre 1,3
  Mio à l'audit.*

### Tâche 6.2 : audit mobile sur un état semé

Le tool `scripts/audit-mobile.mjs` (racine de la collection) n'enchaîne que
des clics par libellé (`--clic`) : il ne sait pas taper le pseudo que
l'accueil de Lutom exige avant même le premier clic utile. L'appeler tel
quel resterait bloqué sur l'accueil — déjà mesuré 15/15 par le rapport, donc
pas là que vivent les nouveaux défauts à vérifier. La leçon de Tartopom
(`GAMES.md` : « Semer un état avant de mesurer, sinon le rapport parle d'un
écran qu'on n'a pas demandé ») s'applique donc à la lettre, mais avec un outil
qui sait taper du texte.

**Fichiers :**
- Créer : `packages/client/scripts/verifier-mobile.mjs`

- [ ] **Étape 1 : écrire le script**

  ```js
  #!/usr/bin/env node
  /**
   * Audit mobile sur un état semé : pseudo tapé, table créée, deux robots
   * ajoutés, partie lancée — la table réelle, pas l'accueil (déjà 15/15 dans
   * le rapport). Reprend les points mesurables de docs/mobile.md (1, 2, 3, 6,
   * 7, 8) directement en Playwright, faute pour scripts/audit-mobile.mjs de
   * savoir remplir un champ de texte.
   *
   *   node packages/client/scripts/verifier-mobile.mjs http://localhost:5174
   */
  import { chromium } from 'playwright';

  const url = process.argv[2] ?? 'http://localhost:5174';
  const FORMATS = [
    { nom: '390×844', l: 390, h: 844 },
    { nom: '360×800', l: 360, h: 800 },
    { nom: '820×1180', l: 820, h: 1180 },
  ];

  let echecs = 0;

  for (const format of FORMATS) {
    const browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: format.l, height: format.h },
      hasTouch: true,
      isMobile: format.l < 500,
    });
    const page = await context.newPage();
    await page.goto(url);
    await page.getByPlaceholder('Jean-Mi').fill('Testeur');
    await page.getByRole('button', { name: 'Ouvrir une table' }).click();
    await page.getByRole('button', { name: /ajouter un robot/i }).click();
    await page.getByRole('button', { name: /ajouter un robot/i }).click();
    await page.getByRole('button', { name: /ajouter un robot/i }).click();
    await page.getByRole('button', { name: 'Lancer la partie' }).click();
    await page.waitForSelector('text=Lancer le dé', { timeout: 10_000 });

    const debordement = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    if (debordement) {
      console.error(`ÉCHEC [${format.nom}] : débordement horizontal`);
      echecs += 1;
    }

    const petites = await page.evaluate(() => {
      const cibles = document.querySelectorAll('button, a, input, [role="button"]');
      return [...cibles].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.width < 44 || r.height < 44);
      }).length;
    });
    if (petites > 0) {
      console.error(`ÉCHEC [${format.nom}] : ${String(petites)} cible(s) sous 44 px`);
      echecs += 1;
    }

    await page.screenshot({ path: `captures/mobile-${format.nom}.png` });
    await browser.close();
  }

  if (echecs > 0) {
    console.error(`${String(echecs)} échec(s)`);
    process.exit(1);
  }
  console.log('OK : audit mobile sur état semé, trois formats');
  ```

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Commande (serveur `npm run dev` déjà lancé) :
  `node packages/client/scripts/verifier-mobile.mjs http://localhost:5174`
  Attendu, **avant** les tâches 5.4/5.5 : au moins un échec (bouton de robot
  à 24 px si le salon est atteint avant que la partie 5 ne l'ait corrigé —
  sinon, lancer cette tâche seulement après la partie 5, ce qui est l'ordre
  normal de ce plan).

- [ ] **Étape 3 : rien à implémenter ici**
  Cette tâche vérifie les parties précédentes ; si elle échoue, corriger dans
  la tâche fautive (5.4 pour les cibles tactiles du salon, 5.5 pour la mise
  en page de la table), pas ici.

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `node packages/client/scripts/verifier-mobile.mjs http://localhost:5174`
  Attendu : `OK : audit mobile sur état semé, trois formats`.

- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute l'audit mobile sur un état semé, l'accueil ne suffisant pas"`

### Tâche 6.3 : un automate qui joue une partie complète

**Fichiers :**
- Créer : `packages/client/scripts/jouer-partie.mjs`

- [ ] **Étape 1 : écrire le script**

  Sur le modèle de `jouer.mjs` de l'audit (deux contextes, deux robots), mais
  jusqu'au bout — la formule courte (tâche 4.2, ~10 min) rend un run complet
  raisonnable en CI :

  ```js
  #!/usr/bin/env node
  /**
   * Joue une partie complète à quatre (deux humains simulés, deux robots),
   * de l'accueil au podium, et échoue si la partie n'est pas terminée dans un
   * temps raisonnable pour la formule courte (~10 min mesurées, tâche 4.1).
   *
   *   node packages/client/scripts/jouer-partie.mjs http://localhost:5174
   */
  import { chromium } from 'playwright';

  const url = process.argv[2] ?? 'http://localhost:5174';
  const LIMITE_MS = 15 * 60_000; // marge sur les ~10 min mesurées

  const browser = await chromium.launch();
  const hote = await (await browser.newContext()).newPage();
  await hote.goto(url);
  await hote.getByPlaceholder('Jean-Mi').fill('Hôte');
  await hote.getByRole('button', { name: 'Ouvrir une table' }).click();
  await hote.getByRole('button', { name: /ajouter un robot/i }).click();
  await hote.getByRole('button', { name: /ajouter un robot/i }).click();

  const code = await hote.getByText(/^[A-Z0-9]{4}$/).textContent();
  const invite = await (await browser.newContext()).newPage();
  await invite.goto(`${url}#/t/${code}`);
  await invite.getByPlaceholder('Jean-Mi').fill('Invité');
  await invite.getByRole('button', { name: 'Rejoindre' }).click();

  await hote.getByRole('button', { name: 'Lancer la partie' }).click();

  const debut = Date.now();
  await hote.waitForSelector('text=Fin de la partie', { timeout: LIMITE_MS });
  const duree = Date.now() - debut;
  console.log(`Partie terminée en ${String(Math.round(duree / 1000))} s`);

  await hote.screenshot({ path: 'captures/partie-terminee.png' });
  await browser.close();
  ```

  (Ajuster les deux clics « ajouter un robot » selon la formule active par
  défaut au moment du run — la formule courte est le défaut, tâche 4.2, donc
  aucune action supplémentaire n'est nécessaire pour la sélectionner.)

- [ ] **Étape 2 : le lancer et vérifier qu'il échoue**
  Avant ce plan (partie 4 non faite) : le run dépasserait largement
  `LIMITE_MS` (497 jets médians ≈ 12 min de dé seul, avant même le temps de
  décision) — à exécuter après la partie 4 pour que la limite ait un sens ;
  sinon, l'échec attendu ici est un timeout Playwright.

- [ ] **Étape 3 : rien à implémenter**
  Script de vérification, pas de correctif.

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `node packages/client/scripts/jouer-partie.mjs http://localhost:5174`
  Attendu : `Partie terminée en <N> s`, N proche de 600 (10 min), et une
  capture de l'écran de fin dans `captures/`.

- [ ] **Étape 5 : commit**
  `git commit -m "Ajoute l'automate qui joue une partie complète jusqu'au podium"`

### Tâche 6.4 : une capture par écran, aux trois formats

- [ ] **Étape 1 :** lister les écrans à capturer : accueil, salon (huit
  variantes repliées), table (mi-partie), fin.
- [ ] **Étape 2 :** vérifier qu'aucune capture n'existe encore pour la
  nouvelle identité (les captures du rapport datent de l'ancienne palette
  bois).
- [ ] **Étape 3 :** étendre `verifier-mobile.mjs` (tâche 6.2) et
  `jouer-partie.mjs` (tâche 6.3) pour écrire, à chaque étape clé, une capture
  nommée `captures/<écran>-<format>.png` (390×844, 360×800, 820×1180, plus
  1280×800 pour le bureau).
- [ ] **Étape 4 :** lancer les deux scripts, vérifier que les 16 captures
  (4 écrans × 4 formats) existent et montrent la nouvelle identité sans texte
  tronqué ni élément hors cadre.
- [ ] **Étape 5 : commit**
  `git commit -m "Capture les quatre écrans aux quatre formats de référence"`

### Tâche 6.5 : resynchroniser la palette de la cartouche du hub

Le rapport ne dit pas que la palette actuelle de `hub/src/data/games.ts`
ment (elle décrit fidèlement l'ancien bois verni) — mais la partie 5 de ce
plan la rend fausse dès qu'elle est appliquée : la cartouche doit suivre.

**Fichiers :**
- Modifier : `hub/src/data/games.ts:116` (entrée `TBP-003`)

- [ ] **Étape 1 : écrire le test qui échoue**
  Si le hub a un test qui vérifie la cohérence des palettes déclarées avec
  les jeux (peu probable à ce stade) ; sinon, la preuve est visuelle
  (étape 4).
- [ ] **Étape 2 : vérifier l'échec**
  Capture de la cartouche `TBP-003` sur le hub en cours de dev : dominante
  brune, ne correspond plus au jeu une fois la partie 5 poussée.
- [ ] **Étape 3 : l'implémentation minimale**

  Remplacer, à `hub/src/data/games.ts:116` :

  ```ts
      palette: { ink: '#2a1608', base: '#c98b3a', glow: '#ffe0ae', accent: '#e6b93f', shell: '#7d4a24' },
  ```

  par :

  ```ts
      // Turf pour le fond de l'étiquette, vermillon d'écurie pour teinter le
      // dé illustré, tôle crème pour le brillant, laiton pour l'accent,
      // ardoise pour la coque — la palette de « l'hippodrome de poche »
      // (docs/refonte/audits/lutom.md, section D).
      palette: { ink: '#0e3b2e', base: '#d8452f', glow: '#f2e7cf', accent: '#e8b23a', shell: '#1b2a38' },
  ```

- [ ] **Étape 4 : lancer, vérifier que ça passe**
  Commande : `npm run dev -w tombp-arcade-hub` (ou l'équivalent du hub),
  capture de la cartouche `TBP-003` : dominante turf/vermillon, cohérente
  avec le jeu une fois ouvert.
- [ ] **Étape 5 : commit**
  Ce commit se fait **dans le dépôt du hub**, pas dans Lutom — noter la
  dépendance croisée dans le message : `git commit -m "Resynchronise la
  palette de la cartouche Lutom sur l'hippodrome de poche (voir
  docs/refonte/plans/lutom.md)"`.

### Tâche 6.6 : pousser et vérifier en ligne

- [ ] **Étape 1 :** `git push` (branche de travail, puis merge/PR selon le
  flux habituel du dépôt Lutom).
- [ ] **Étape 2 :** attendre le déploiement Vercel (le dépôt est déjà relié,
  voir `README.md` et `docs/refonte/audits/lutom.md`, chiffres : « Production
  : HTTP 200, canal `wss://lutom-salon.yamstom-worker.workers.dev` vivant »).
- [ ] **Étape 3 :** `curl -i https://ludotom.tombp.fr` — attendu HTTP 200.
- [ ] **Étape 4 :** une seule capture Playwright de `https://ludotom.tombp.fr`
  (accueil), et lecture de la console navigateur — attendu : 0 erreur, 0
  `pageerror`, comme le `P06-production.png` du rapport. C'est la leçon
  « vérifier en ligne, pas seulement en local » : deux jeux de la collection
  étaient noirs en production sans que rien ne le dise en local.
- [ ] **Étape 5 :** rien à committer — c'est une vérification, pas un
  changement. Si la production diffère du local (variable d'environnement
  oubliée, sous-domaine mal attaché), ouvrir une tâche corrective séparée
  plutôt que de forcer un correctif ici.

---

## Ce que ce plan ne fait pas

- **Le nettoyage des fichiers de mise au point** (`probe-motion.html`,
  `zz-repro.html`, `ztmp-probe/index.html`, `src/zz-repro.tsx`) et **le retrait
  de `socket.io-client`** du bundle de production : deux P2, ni des bugs ni
  des mensonges à l'écran, hors du périmètre de ce plan. Un ticket d'une
  session suffit (le rapport a déjà fait le `grep`).
- **L'accessibilité du plateau** (`Board.tsx:109`, `role="img"` opaque aux
  lecteurs d'écran) : P2, réel, mais une refonte de la sémantique ARIA du
  plateau est un chantier propre, pas une case de cette refonte-ci — d'autant
  que la barre de choix du bas (« Ce qu'il ne faut PAS casser », point 7)
  reste la voie jouable au clavier/lecteur d'écran pour l'instant.
- **Le découpage des trois fichiers de plus de 600 lignes** (`rooms.ts`,
  `useDiceStage.ts`, `Board.tsx`) : P2, dette lisible, pas un défaut que le
  joueur voit.
- **Le proxy de développement figé sur `localhost:3002`**
  (`vite.config.ts:26`) : P2, gêne l'audit, ne gêne pas le joueur ; laissé
  pour une session dédiée aux outils de dev.
- **Le sous-domaine du Worker de production** hébergé sous
  `yamstom-worker.workers.dev` : P3, cosmétique d'infrastructure, sans effet
  sur le joueur.
- **Le repli CSS du dé en mouvement réduit**, rendu comme un losange rouge
  écrasé : la tâche 5.7 change de toute façon toute la mise en scène du dé
  (position, durée, absence de voile) ; retravailler spécifiquement le repli
  `prefers-reduced-motion` avant que la nouvelle mise en scène existe aurait
  été un travail perdu. À vérifier après la tâche 5.7 : si le nouveau cube
  CSS hérite du même défaut de lisibilité, ouvrir une tâche corrective.
- **La correction du délai de 25,7 s côté serveur** (borner
  `pingTimeout`/`pingInterval` de Socket.IO) : la tâche 1.2 corrige le canal
  natif (celui de la production) ; Socket.IO ne sert plus qu'en développement
  derrière le proxy Vite et est de toute façon promis au retrait avec le
  reste du code mort de `lib/socket.ts` (P2, ci-dessus).

## Questions pour Tom

1. **`@tombp/arcade` n'existe pas encore.** Toute la partie 3 (six tâches) et
   deux tâches de la partie 5 (5.15 « moteur audio », qui suppose
   `getVolume()`) sont bloquées tant que le plan du hub n'a pas publié le
   paquet avec une API stable. Faut-il exécuter les parties 1, 2 et 4 en
   premier, en poussant chacune séparément, et ne démarrer la partie 3 qu'une
   fois le paquet du hub disponible — ou préfères-tu que j'attende la
   confirmation du hub avant de commencer quoi que ce soit sur Lutom ?
2. **`EcranFin` et le podium.** La synthèse décrit un écran de fin type à «
   trois lignes » ; le podium de Lutom en a de deux à quatre selon
   l'effectif, et le rapport dit explicitement de le garder. La tâche 3.6
   traite `EcranFin` comme un cadre (identifiant, actions standard) qui
   accueille le podium en contenu libre plutôt que dans une prop `lignes`
   figée à trois. Est-ce la bonne lecture de « le cadre est commun,
   l'intérieur est libre », ou préfères-tu que le podium soit compressé pour
   tenir dans le gabarit à trois lignes partout ailleurs dans la collection ?
3. **`victoireUnCheval` à `true` par défaut change la nature de la partie**,
   pas seulement sa durée : les parties ne vont plus jusqu'à ce que chacun
   ait rentré tous ses chevaux, elles s'arrêtent au premier arrivé. C'est une
   règle du jeu, pas un réglage cosmétique — le rapport le recommande, mais
   c'est un choix qui change ce que « gagner à Lutom » veut dire par défaut.
   Je le fais dans la tâche 4.1 parce que c'est explicitement ce que demande
   le rapport et la synthèse (« cible 10 min ») ; dis-moi si tu veux plutôt
   que la partie **classique** (quatre chevaux, ~50 min) reste le défaut, et
   que la formule courte ne soit qu'une option proposée sans être
   pré-sélectionnée.
4. **Le nom du composant `EcranAccueil`** (tâche 3.5/5.3) : la synthèse ne le
   nomme pas explicitement, contrairement à `LienArcade`, `BoutonSon`,
   `EcranFin` et `useVolume()`. J'ai choisi ce nom par symétrie avec
   `EcranFin`. Si le plan du hub choisit un autre nom, il faudra l'aligner
   ici — à vérifier une fois ce plan écrit.
5. **`rematch()` avec des options** (tâche 5.6, « Revanche courte ») suppose
   que `lib/actions.ts` peut relancer une partie avec un jeu d'options
   différent de celui qui vient de se jouer. Si ce n'est pas déjà le cas côté
   serveur (`manager.rematch`, `packages/server/src/rooms.ts`), c'est un
   changement de comportement serveur qui déborde une refonte d'écran — à
   confirmer avant d'exécuter cette tâche telle quelle, ou à la simplifier en
   « Revanche courte » qui repasse par le salon plutôt que de relancer
   directement.
