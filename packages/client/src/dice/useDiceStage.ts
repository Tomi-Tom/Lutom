/**
 * Le lancer de dé : décision, minutage, pilotage du moteur 3D.
 *
 * Une règle domine tout ce fichier : **le serveur a déjà tiré la valeur**
 * (R25/D18). Le dé ne décide de rien, il raconte. L'animation n'a donc jamais
 * besoin d'attendre la physique pour savoir quoi afficher — ce qui la rend
 * insensible à un onglet en arrière-plan, à une carte graphique lente ou à une
 * promesse qui ne se résout pas. La physique n'est là que pour la beauté du
 * geste, et pour vérifier après coup qu'elle a bien posé la face demandée.
 *
 * Deux rendus, une seule interface (`DiceEngine`) : le jet 3D quand la machine
 * le permet, un cube CSS sinon. Rien d'autre dans l'application ne sait que
 * `dice-box-threejs` existe.
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type DiceBox from '@3d-dice/dice-box-threejs';
import type { DiceBoxConfig, DiceColorSet, DiceResults } from '@3d-dice/dice-box-threejs';

import { PACE } from '@lutom/engine';

import { prefersReducedMotion, type Camp } from '../anim/tokens.js';
import { useQualite } from '../lib/qualite/index.js';
import { campAtSeat, useStore } from '../lib/store.js';

/** Identifiant du noeud qui accueille le canevas 3D. Le paquet exige un sélecteur. */
export const DICE_HOST_ID = 'lutom-dice-host';

export type DiceMode = 'webgl' | 'css';

/**
 * Étapes de la mise en scène.
 *
 * `throwing` le dé roule · `reading` la valeur s'inscrit en grand ·
 * `leaving` tout s'efface · `idle` la scène est transparente mais présente,
 * car le canevas ne doit jamais quitter le document.
 */
export type DicePhase = 'idle' | 'throwing' | 'reading' | 'leaving';

/* --- Minutage ---------------------------------------------------------- */

/**
 * Le dé a le temps que la file lui donne (`PACE.roll`, 780 ms ; 520 ms pour
 * un essai suivant), et dans ce temps il doit **se poser, puis se laisser
 * lire**. Rien ne dit la face avant qu'il soit posé : ni le bandeau, ni le
 * panneau, ni le chiffre en grand (audit de la table, constat 3 — la face
 * s'affichait à 0 ms, et le chiffre s'inscrivait à 320 ms sur un dé 3D encore
 * en l'air qui montrait une autre face).
 *
 * Le jet 3D se pose quand sa physique s'arrête. S'il n'est pas posé à
 * l'échéance (`throwCapMs`), on ne le laisse pas mentir : le canevas s'efface
 * et le cube de repli apparaît, posé net sur la bonne face.
 */

/** Temps minimal de lecture, dé posé, avant que tout s'efface. */
export const READ_MS = 220;

/** Fondu de sortie du dé et de sa valeur. */
export const LEAVE_MS = 100;

/** Plancher du jet : en deçà, ce n'est plus un lancer. */
export const MIN_THROW_MS = 160;

/** Plafond du culbutage du cube de repli, quand le budget est large. */
export const CSS_THROW_MS = 460;

/**
 * Délai de secours avant d'abandonner la promesse du moteur 3D.
 *
 * Dans un onglet en arrière-plan, `requestAnimationFrame` est bridé : la
 * promesse de `roll()` ne se résout alors jamais. On ne s'en sert que pour
 * relâcher le verrou et vérifier la face, jamais pour avancer l'animation.
 */
export const GUARD_MS = 4_000;

/** Au-delà, on considère que le moteur 3D ne démarrera pas et on bascule sur le repli. */
export const INIT_MS = 2_000;

export interface StageTiming {
  /** Échéance du jet : passé ce délai, le dé est posé coûte que coûte. */
  throwCapMs: number;
  /** Culbutage du cube de repli. */
  cssThrowMs: number;
  readMs: number;
  leaveMs: number;
  /** Le budget entier : le dé a disparu quand la file passe à la suite. */
  totalMs: number;
}

/**
 * Minutage d'un jet, dans le budget que la file lui accorde.
 *
 * `budgetMs` est déjà compressé par le tempo de la file ; on en retire la
 * lecture et la sortie, et le reste est au jet.
 */
export function stageTiming(budgetMs: number): StageTiming {
  const total = Math.max(1, Math.round(budgetMs));
  const leaveMs = Math.min(LEAVE_MS, Math.round(total * 0.15));
  const wantedRead = Math.min(READ_MS, Math.round(total * 0.3));
  // Le jet garde son plancher ; c'est la lecture qui cède quand tout est court.
  const throwCapMs = Math.max(Math.min(MIN_THROW_MS, total - leaveMs), total - leaveMs - wantedRead);
  return {
    throwCapMs,
    cssThrowMs: Math.min(CSS_THROW_MS, throwCapMs),
    readMs: total - leaveMs - throwCapMs,
    leaveMs,
    totalMs: total,
  };
}

/* --- Faces ------------------------------------------------------------- */

/** Rotation en degrés, dans l'ordre `rotateX rotateY rotateZ` de CSS. */
export interface FaceSpin {
  x: number;
  y: number;
  z: number;
}

/** Ramène n'importe quoi sur une face de d6 : un dé n'a jamais de face 0 ni 7. */
export function clampFace(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(6, Math.max(1, Math.round(value)));
}

/**
 * Où chaque face est collée sur le cube de repli.
 *
 * Faces opposées à 7, comme sur un vrai dé : 1/6, 3/4, 5/2. Chaque placement
 * n'emploie qu'un seul axe — c'est ce qui permet d'inverser la rotation en
 * niant l'angle, sans composer de matrices.
 */
export function facePlacement(value: number): FaceSpin {
  switch (clampFace(value)) {
    case 1:
      return { x: 0, y: 0, z: 0 };
    case 6:
      return { x: 0, y: 180, z: 0 };
    case 3:
      return { x: 0, y: 90, z: 0 };
    case 4:
      return { x: 0, y: -90, z: 0 };
    case 5:
      return { x: 90, y: 0, z: 0 };
    default:
      return { x: -90, y: 0, z: 0 };
  }
}

/**
 * Rotation à donner au cube pour présenter `value` au spectateur.
 *
 * C'est l'inverse du placement de la face : le résultat est donc imposé par
 * construction, sans physique et sans hasard. C'est tout l'intérêt du repli.
 */
export function faceSpin(value: number): FaceSpin {
  const placed = facePlacement(value);
  return { x: -placed.x, y: -placed.y, z: -placed.z };
}

/* --- Hasard reproductible ---------------------------------------------- */

/**
 * Petit brassage entier, pour tirer un lancer différent à chaque jet.
 *
 * Reproductible à partir de l'identifiant du lancer : deux rendus du même jet
 * donnent la même trajectoire, donc le cube ne saute pas au premier rendu venu.
 */
function hash(seed: number): number {
  let value = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return (value ^ (value >>> 16)) >>> 0;
}

/** Point de départ du cube de repli, en pourcentage de la scène. */
export function tossFrom(seed: number): { x: number; y: number } {
  const noise = hash(seed);
  const x = ((noise % 61) - 30) * 1.4;
  const y = -30 - ((noise >>> 8) % 26);
  return { x: Math.round(x), y: Math.round(y) };
}

/** Nombre de tours complets du culbutage : un jet mou n'est pas un jet. */
export function tossTurns(seed: number): number {
  return 2 + ((hash(seed + 7) >>> 4) % 3);
}

/* --- Choix du rendu ---------------------------------------------------- */

export interface DiceEnvironment {
  /** Un contexte WebGL a pu être obtenu. */
  webgl: boolean;
  /** Le système demande moins de mouvement. */
  reducedMotion: boolean;
  /** Le joueur a demandé le dé simplifié. */
  simplified: boolean;
}

/**
 * Le repli n'est pas une avarie, c'est un mode de fonctionnement.
 *
 * Il sert dès que la 3D est impossible, indésirable ou trop lente à démarrer.
 * Le jeu ne doit jamais dépendre d'elle pour rester jouable.
 */
export function pickMode(env: DiceEnvironment): DiceMode {
  if (!env.webgl || env.reducedMotion || env.simplified) return 'css';
  return 'webgl';
}

function hasWebgl(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    // Deux canevas : une tentative de contexte ratée peut condamner le premier.
    const modern = document.createElement('canvas').getContext('webgl2');
    if (modern !== null) return true;
    return document.createElement('canvas').getContext('webgl') !== null;
  } catch {
    return false;
  }
}

/** Préférence explicite du joueur : `?dice=simple` dans l'adresse, ou `lutom.dice`. */
function wantsSimplified(): boolean {
  const simple = (raw: string | null): boolean =>
    raw === 'simple' || raw === 'css' || raw === '2d';
  try {
    if (typeof location !== 'undefined' && simple(new URLSearchParams(location.search).get('dice'))) {
      return true;
    }
    return simple(localStorage.getItem('lutom.dice'));
  } catch {
    return false;
  }
}

function detectMode(): DiceMode {
  return pickMode({
    webgl: hasWebgl(),
    reducedMotion: prefersReducedMotion(),
    simplified: wantsSimplified(),
  });
}

/* --- Interface commune aux deux rendus --------------------------------- */

export interface RollRequest {
  /** Face imposée par le serveur. Le rendu doit s'y arrêter, pas la choisir. */
  value: number;
  /** Camp du lanceur : on doit lire à qui c'est sans lire un nom. */
  camp: Camp;
}

/**
 * Ce qu'un lanceur de dé doit savoir faire, quelle que soit sa technologie.
 *
 * Le repli CSS l'implémente en pilotant l'état React de `CssDice` ; le moteur
 * 3D l'implémente en pilotant `dice-box-threejs`. La mise en scène, elle, ne
 * connaît que cette interface.
 */
export interface DiceEngine {
  readonly mode: DiceMode;
  /** Joue un jet. Résout sur la face réellement obtenue, jamais ne rejette. */
  roll: (request: RollRequest) => Promise<number>;
  /** Coupe le jet en cours : la valeur est posée sans attendre. */
  cut: () => void;
  dispose: () => void;
}

/* --- Moteur 3D --------------------------------------------------------- */

/**
 * Réglages de la boîte 3D.
 *
 * Le réglage par défaut du paquet met environ trois secondes à s'immobiliser,
 * ce qui est intenable dans une partie où l'on relance à chaque 6. On alourdit
 * donc fortement la gravité — le temps de chute varie en 1/√g — et on réduit
 * l'élan, sans le supprimer : le dé doit encore traverser la table.
 *
 * `theme_texture: 'none'` et `sounds: false` sont indispensables : ce sont les
 * deux seuls réglages qui déclencheraient un chargement de fichier externe.
 */
/**
 * Pesanteur et sommeil du dé, mesurés (sonde de physique, 8 jets par réglage).
 *
 * Le dé de `cannon-es` ne s'endort qu'après une seconde entière sous une
 * vitesse minuscule : réglé d'origine, un jet durait 1,2 à 2,4 s et dépassait
 * toujours les 460 ms que la file lui donne. Pesanteur forte, élan réduit et
 * sommeil rapide le posent en 0,2 à 0,57 s (médiane 0,38 s) ; le reste est
 * relayé par le cube posé à l'échéance.
 */
const GRAVITY = 10000;
const SLEEP_TIME_S = 0.05;
const SLEEP_SPEED = 150;

function boxConfig(host: HTMLElement, splendid: boolean): Partial<DiceBoxConfig> {
  return {
    assetPath: './',
    sounds: false,
    // Les ombres et le verre sont le palier « Splendide » ; « Équilibré » s'en passe.
    shadows: splendid,
    framerate: 1 / 60,
    // Deux fois la pesanteur d'origine, pas quinze. Une gravité écrasante
    // plaquait le dé au sol dès son entrée : il s'immobilisait dans le coin où
    // il était apparu, souvent à cheval sur le bord de la fenêtre, au lieu de
    // rouler vers le centre. On garde un temps de chute court sans sacrifier la
    // course.
    gravity_multiplier: GRAVITY,
    // L'élan compense la gravité réduite : le dé traverse franchement la table
    // et finit sa course au milieu, là où on le regarde.
    strength: 0.7,
    baseScale: baseScaleFor(host),
    light_intensity: 0.95,
    // Lampe chaude au-dessus de la table, comme partout ailleurs dans Lutom.
    color_spotlight: 0xffe6c4,
    theme_surface: 'taverntable',
    // Les deux seuls réglages capables de déclencher un chargement de fichier
    // externe : aucune texture, aucun son. Le paquet devient autonome.
    theme_texture: 'none',
    theme_material: splendid ? 'glass' : 'plastic',
    theme_colorset: 'white',
  };
}

/**
 * Taille du dé, en unités du monde, déduite de la fenêtre.
 *
 * `baseScale` est figé à la construction, et la scène couvre tout l'écran :
 * une valeur fixe donnerait un dé énorme sur un téléphone et minuscule sur un
 * grand écran. On vise environ un cinquième du plus petit côté.
 */
function baseScaleFor(host: HTMLElement): number {
  const side = Math.min(host.clientWidth, host.clientHeight);
  if (side <= 0) return 165;
  return Math.round(Math.min(260, Math.max(80, side * 0.27)));
}

/**
 * La boîte 3D, unique pour toute la session.
 *
 * Elle vit au niveau du module et non dans un état React : le double montage
 * de `StrictMode` détruirait sinon la scène juste après l'avoir construite, et
 * le premier jet de la partie arriverait sur un canevas vide.
 */
interface SharedBox {
  /** Résolue avec la boîte prête à jouer ; rejetée si elle échoue ou traîne. */
  ready: Promise<DiceBox>;
  /**
   * La boîte dès qu'elle existe, prête ou non : c'est elle qu'il faudra
   * détruire. Une boîte au lieu d'un champ direct, parce qu'elle est remplie
   * depuis l'import asynchrone, avant que la scène partagée n'existe.
   */
  handle: { current: DiceBox | null };
  /** Numéro du jet courant : tout ce qui n'en vient pas est périmé. */
  generation: number;
  /** Vrai tant qu'un jet est en vol. */
  busy: boolean;
  /** Quadrant dont la laque est déjà chargée : on ne recharge pas pour rien. */
  quadrant: number | null;
  /** Nombre de scènes montées. Le double effet de StrictMode le fait osciller. */
  users: number;
}

let shared: SharedBox | null = null;
let pendingDisposal: ReturnType<typeof setTimeout> | null = null;

/** Attend `ms`, puis échoue : garde-fou à opposer à une promesse qui peut ne jamais venir. */
function expire(ms: number, reason: string): Promise<never> {
  return new Promise((_resolve, reject) => {
    setTimeout(() => {
      reject(new Error(reason));
    }, ms);
  });
}

/** Matière des dés, fixée à la construction de la boîte selon le palier. */
let diceMaterial = 'glass';

function colorSetFor(camp: Camp): DiceColorSet {
  return {
    // Un nom par camp : le paquet met les jeux de couleurs en cache par nom.
    name: `lutom-camp-${String(camp.quadrant)}`,
    background: camp.color,
    foreground: camp.ink,
    outline: camp.shade,
    // « none » est la seule valeur qui ne déclenche aucun chargement d'image.
    texture: 'none',
    material: diceMaterial,
  };
}

/**
 * Construit la boîte si besoin, et rend la scène partagée.
 *
 * L'import est dynamique : les 700 ko de three.js et de cannon-es ne doivent
 * pas peser sur le premier écran, qui n'a pas encore de dé à lancer.
 */
function acquireBox(host: HTMLElement, splendid: boolean): SharedBox {
  diceMaterial = splendid ? 'glass' : 'plastic';
  if (pendingDisposal !== null) {
    clearTimeout(pendingDisposal);
    pendingDisposal = null;
  }

  const existing = shared;
  if (existing !== null) {
    existing.users += 1;
    // Le noeud d'accueil a pu être remplacé : on y ramène le canevas.
    const box = existing.handle.current;
    const canvas = box?.renderer?.domElement;
    if (box !== null && canvas !== undefined && canvas.parentNode !== host) {
      host.appendChild(canvas);
      box.container = host;
    }
    return existing;
  }

  const handle: { current: DiceBox | null } = { current: null };

  const ready = (async () => {
    const module = await import('@3d-dice/dice-box-threejs');
    // Toute la configuration passe par le constructeur : `updateConfig` ne
    // recharge en réalité que les jeux de couleurs (bogue amont, `Object.apply`).
    const box = new module.default(`#${DICE_HOST_ID}`, boxConfig(host, splendid));
    handle.current = box;
    // Développement seulement : de quoi mesurer la physique depuis un navigateur piloté.
    if (import.meta.env.DEV) (window as unknown as { __lutomDe?: DiceBox }).__lutomDe = box;

    await Promise.race([box.initialize(), expire(INIT_MS, 'dé 3D trop lent à démarrer')]);

    // Chaque dé créé s'endort vite (voir `GRAVITY`).
    box.world?.addEventListener('addBody', (event: { body?: { sleepTimeLimit: number; sleepSpeedLimit: number } }) => {
      if (event.body === undefined) return;
      event.body.sleepTimeLimit = SLEEP_TIME_S;
      event.body.sleepSpeedLimit = SLEEP_SPEED;
    });

    // Sans cela le rendu se fait à la résolution CSS : sur un écran dense, le
    // dé paraîtrait flou à côté d'une interface entièrement vectorielle.
    const renderer = box.renderer;
    if (renderer !== undefined && typeof window !== 'undefined') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(host.clientWidth, host.clientHeight);
    }
    return box;
  })();
  // Le montage s'abonne aussi à cette promesse ; ce filet évite qu'un échec
  // ne remonte comme rejet non traité si personne ne l'attend encore.
  ready.catch(() => undefined);

  const created: SharedBox = { ready, handle, generation: 0, busy: false, quadrant: null, users: 1 };
  shared = created;
  return created;
}

/**
 * Rend une scène. La destruction est différée d'un tour de boucle.
 *
 * `StrictMode` démonte puis remonte immédiatement : détruire tout de suite
 * reconstruirait la scène à chaque montage, avec un contexte WebGL perdu à
 * chaque fois. Le report annule ce faux démontage, sans rien laisser fuir en
 * cas de démontage véritable.
 */
function releaseBox(): void {
  const current = shared;
  if (current === null) return;
  current.users -= 1;
  if (current.users > 0) return;

  pendingDisposal = setTimeout(() => {
    pendingDisposal = null;
    const doomed = shared;
    if (doomed === null || doomed.users > 0) return;
    shared = null;
    const box = doomed.handle.current;
    if (box === null) return;
    try {
      box.clearDice();
    } catch {
      // Une scène jamais initialisée n'a rien à balayer.
    }
    const renderer = box.renderer;
    if (renderer !== undefined) {
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    }
  }, 0);
}

/** Face réellement affichée par le moteur, ou `null` s'il n'a rien rendu. */
export function readFaceValue(results: DiceResults | undefined): number | null {
  if (results === undefined) return null;
  const face = results.sets[0]?.rolls[0]?.value;
  if (typeof face === 'number' && Number.isFinite(face)) return face;
  return Number.isFinite(results.total) ? results.total : null;
}

/** Notation du paquet : « 1d6@4 » impose la face finale. C'est tout son intérêt. */
export function notationFor(value: number): string {
  return `1d6@${String(clampFace(value))}`;
}

interface WebglEngine {
  engine: DiceEngine;
  /** Résolue quand la scène est jouable, rejetée s'il faut se replier. */
  ready: Promise<unknown>;
}

function createWebglEngine(host: HTMLElement, splendid: boolean): WebglEngine {
  const dice = acquireBox(host, splendid);

  const engine: DiceEngine = {
    mode: 'webgl',
    async roll(request) {
      // Deux jets concurrents : le paquet balaie la table du premier et sa
      // promesse ne se résout plus jamais. On la déclare périmée au lieu de
      // l'attendre — sans quoi la table se figerait au deuxième 6.
      if (dice.busy) {
        // Un jet était encore en vol : le paquet vient de balayer sa table et
        // sa promesse ne se résoudra jamais. On la déclare perdue ici, plutôt
        // que d'attendre un verrou qui ne se relâcherait plus.
        dice.busy = false;
      }
      dice.generation += 1;
      const generation = dice.generation;
      dice.busy = true;

      try {
        const box = await dice.ready;
        if (generation !== dice.generation) return request.value;

        if (dice.quadrant !== request.camp.quadrant) {
          await box.updateConfig({ theme_customColorset: colorSetFor(request.camp) });
          dice.quadrant = request.camp.quadrant;
        }
        if (generation !== dice.generation) return request.value;

        const results = await Promise.race([
          box.roll(notationFor(request.value)),
          expire(GUARD_MS, 'jet 3D sans réponse'),
        ]);

        const shown = readFaceValue(results);
        if (shown !== null && shown !== clampFace(request.value)) {
          // La valeur inscrite en grand reste celle du serveur : on veut savoir
          // que la physique a menti, pas laisser le dé contredire la partie.
          console.warn(
            `[lutom] le dé s'est arrêté sur ${String(shown)} au lieu de ${String(request.value)}`,
          );
        }
        return shown ?? request.value;
      } catch {
        // Onglet en arrière-plan, contexte perdu, jet périmé : la mise en scène
        // ne dépend pas de cette promesse, elle tient déjà la valeur du serveur.
        return request.value;
      } finally {
        if (generation === dice.generation) dice.busy = false;
      }
    },
    cut() {
      // Une simulation physique ne s'arrête pas proprement en plein vol : c'est
      // la mise en scène qui saute à la valeur, le canevas s'efface plus tôt.
    },
    dispose() {
      releaseBox();
    },
  };

  return { engine, ready: dice.ready };
}

/* --- Mise en scène ----------------------------------------------------- */

/** Un jet tel que l'écran doit le raconter. */
export interface DiceShot {
  /** Identifiant du lancer, strictement croissant : clé d'animation. */
  id: number;
  seat: number;
  value: number;
  /** Rang dans la série de trois essais, pour l'afficher. */
  rerollIndex: number;
  camp: Camp;
  /** Rotation finale du cube de repli : le résultat y est imposé. */
  spin: FaceSpin;
  /** Départ du cube de repli, en pourcentage de la scène. */
  from: { x: number; y: number };
  turns: number;
  /** Durée du culbutage. Passe à zéro quand on coupe : le cube se pose net. */
  spinMs: number;
  /**
   * Le jet 3D n'était pas posé à l'échéance (ou le joueur l'a coupé) : le
   * canevas s'efface, le cube de repli se montre posé sur la bonne face.
   */
  cut: boolean;
}

export interface DiceStageView {
  mode: DiceMode;
  phase: DicePhase;
  shot: DiceShot | null;
  /** Le minutage réellement appliqué : la feuille de style le lit, elle n'en invente pas. */
  timing: StageTiming;
  /** Noeud d'accueil du canevas 3D. Jamais retiré du document, jamais masqué en `display`. */
  hostRef: RefObject<HTMLDivElement | null>;
  /** Coupe le jet en cours et affiche le résultat tout de suite. */
  cut: () => void;
  /** Temps réel mis par le dernier jet pour se poser, en ms (mesure). */
  settledMs: number | null;
}

/**
 * Pilote la scène du dé, du premier montage à la dernière image.
 *
 * Le hook ne lit qu'une chose de l'état global : `roll`. Un identifiant neuf
 * vaut un jet neuf, même à valeur identique — c'est ce qui fait qu'un 6 suivi
 * d'un 6 se voit deux fois. Il rend la pose au magasin (`settleRoll`) : c'est
 * l'instant où la face a le droit d'exister ailleurs que sur le dé.
 */
export function useDiceStage(): DiceStageView {
  const roll = useStore((state) => state.roll);
  const rollId = roll?.id ?? null;
  const rollRef = useRef(roll);
  rollRef.current = roll;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DiceEngine | null>(null);
  const cutRef = useRef<(() => void) | null>(null);

  // Ce que la machine sait faire (WebGL présent, 3D démarrée)…
  const [capable, setMode] = useState<DiceMode>(() => detectMode());
  // … et ce qu'elle tient : au palier « Économie », le dé est en CSS. Le
  // palier se décide seul (sonde de temps d'image, `lib/qualite`) : sans GPU,
  // la table tombait à 0,5 image/s avec le dé 3D, contre 17 en CSS.
  const { palier } = useQualite();
  const mode: DiceMode = capable === 'webgl' && palier !== 'bas' ? 'webgl' : 'css';
  const [phase, setPhase] = useState<DicePhase>('idle');
  const [shot, setShot] = useState<DiceShot | null>(null);
  const [timing, setTiming] = useState<StageTiming>(() => stageTiming(PACE.roll));
  const [settledMs, setSettledMs] = useState<number | null>(null);

  // Montage du moteur 3D. Il vit tant que l'application vit : le premier jet ne
  // doit pas payer la construction d'une scène three.js.
  useEffect(() => {
    if (mode !== 'webgl') return;
    const host = hostRef.current;
    if (host === null) return;

    const { engine, ready } = createWebglEngine(host, palier === 'haut');
    engineRef.current = engine;
    let alive = true;
    ready.catch((error: unknown) => {
      // Démarrage trop long, WebGL indisponible en pratique : on bascule
      // définitivement sur le repli pour la session, sans rien casser.
      console.warn('[lutom] dé 3D indisponible, repli sur le cube CSS', error);
      if (alive) setMode('css');
    });

    return () => {
      alive = false;
      engineRef.current = null;
      engine.dispose();
    };
  }, [mode]);

  useEffect(() => {
    const current = rollRef.current;
    if (rollId === null || current === null) return;

    // On lit la partie au vol plutôt que de s'y abonner : le quadrant du siège
    // ne change pas en cours de jet, et s'y abonner relancerait l'animation à
    // chaque synchronisation.
    const camp = campAtSeat(useStore.getState().game, current.seat);
    const plan = stageTiming(current.budgetMs);
    const engine = engineRef.current;
    const threeD = engine !== null && engine.mode === 'webgl';
    const next: DiceShot = {
      id: current.id,
      seat: current.seat,
      value: current.value,
      rerollIndex: current.rerollIndex,
      camp,
      spin: faceSpin(current.value),
      from: tossFrom(current.id),
      turns: tossTurns(current.id),
      spinMs: plan.cssThrowMs,
      cut: false,
    };

    const started = performance.now();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, run: () => void): void => {
      timers.push(setTimeout(run, Math.max(0, ms - (performance.now() - started))));
    };
    let revealed = false;

    /** Le dé est posé : la valeur s'inscrit partout, puis tout s'efface à la fin du budget. */
    const reveal = (cutShort: boolean): void => {
      if (revealed) return;
      revealed = true;
      setSettledMs(Math.round(performance.now() - started));
      if (cutShort) setShot((shown) => (shown === null ? shown : { ...shown, spinMs: 0, cut: true }));
      setPhase('reading');
      useStore.getState().settleRoll(current.id);
      at(plan.totalMs - plan.leaveMs, () => setPhase('leaving'));
      at(plan.totalMs, () => {
        setPhase('idle');
        setShot(null);
      });
    };

    setTiming(plan);
    setShot(next);
    setPhase('throwing');
    if (threeD) {
      // La physique dit quand le dé est posé ; l'échéance la rattrape si elle traîne.
      void engine.roll({ value: current.value, camp }).then(() => reveal(false));
      at(plan.throwCapMs, () => reveal(true));
    } else {
      void engine?.roll({ value: current.value, camp });
      at(plan.cssThrowMs, () => reveal(false));
    }

    cutRef.current = () => {
      engineRef.current?.cut();
      reveal(true);
    };

    return () => {
      for (const timer of timers) clearTimeout(timer);
      revealed = true;
      cutRef.current = null;
    };
  }, [rollId]);

  const cut = useCallback(() => {
    const run = cutRef.current;
    if (run !== null) run();
  }, []);

  // Un clic ou la barre d'espace abrègent le jet. Pendant l'animation la table
  // est neutralisée (`syncing`), aucun autre raccourci n'est en concurrence.
  useEffect(() => {
    if (phase !== 'throwing') return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      cut();
    };
    const onPointer = (): void => cut();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [phase, cut]);

  return { mode, phase, shot, timing, hostRef, cut, settledMs };
}
