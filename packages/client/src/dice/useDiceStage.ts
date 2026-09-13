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

import { prefersReducedMotion, REDUCED_TEMPO, type Camp } from '../anim/tokens.js';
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
 * Temps donné au dé pour s'immobiliser, en millisecondes.
 *
 * Volontairement **sous** `HOLD['dice-rolled']` : avec la variante des trois
 * essais, trois lancers se suivent à l'intervalle de la pose, et une valeur
 * qui s'inscrirait pile à l'instant du suivant ne serait jamais lue.
 *
 * Le jet entier durait 1 460 ms, et la table était floutée pendant tout ce
 * temps : 1,5 s × 497 jets, soit 12,4 minutes de partie passées à ne pas voir
 * le plateau (rapport, P0 après le rythme). Le voile a disparu — le dé roule
 * maintenant dans son coin — et la scène est ramenée à 700 ms. La physique n'a
 * pas besoin d'être finie pour que la valeur s'inscrive : le serveur l'a déjà
 * tirée, et le dé ne fait que la raconter. Un jet un peu long finit de rouler
 * derrière le chiffre, dans son coin, sans rien retenir.
 */
export const THROW_MS = 320;

/** Temps pendant lequel la valeur reste inscrite en très grand. */
export const READ_MS = 280;

/** Fondu de sortie du dé et de sa valeur. */
export const LEAVE_MS = 100;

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
  throwMs: number;
  readMs: number;
  leaveMs: number;
  totalMs: number;
}

/**
 * Minutage complet d'un jet, tempo compris.
 *
 * `tempo` comprime sans jamais supprimer d'étape : à 0,25 le jet dure encore
 * 365 ms, on voit toujours le dé, la valeur, puis la sortie — dans cet ordre.
 */
export function stageTiming(tempo: number): StageTiming {
  const scale = (ms: number): number => Math.max(1, Math.round(ms * tempo));
  const throwMs = scale(THROW_MS);
  const readMs = scale(READ_MS);
  const leaveMs = scale(LEAVE_MS);
  return { throwMs, readMs, leaveMs, totalMs: throwMs + readMs + leaveMs };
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
function boxConfig(host: HTMLElement): Partial<DiceBoxConfig> {
  return {
    assetPath: './',
    sounds: false,
    shadows: true,
    framerate: 1 / 60,
    // Deux fois la pesanteur d'origine, pas quinze. Une gravité écrasante
    // plaquait le dé au sol dès son entrée : il s'immobilisait dans le coin où
    // il était apparu, souvent à cheval sur le bord de la fenêtre, au lieu de
    // rouler vers le centre. On garde un temps de chute court sans sacrifier la
    // course.
    gravity_multiplier: 800,
    // L'élan compense la gravité réduite : le dé traverse franchement la table
    // et finit sa course au milieu, là où on le regarde.
    strength: 1.4,
    baseScale: baseScaleFor(host),
    light_intensity: 0.95,
    // Lampe chaude au-dessus de la table, comme partout ailleurs dans Lutom.
    color_spotlight: 0xffe6c4,
    theme_surface: 'taverntable',
    // Les deux seuls réglages capables de déclencher un chargement de fichier
    // externe : aucune texture, aucun son. Le paquet devient autonome.
    theme_texture: 'none',
    theme_material: 'glass',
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

function colorSetFor(camp: Camp): DiceColorSet {
  return {
    // Un nom par camp : le paquet met les jeux de couleurs en cache par nom.
    name: `lutom-camp-${String(camp.quadrant)}`,
    background: camp.color,
    foreground: camp.ink,
    outline: camp.shade,
    // « none » est la seule valeur qui ne déclenche aucun chargement d'image.
    texture: 'none',
    material: 'glass',
  };
}

/**
 * Construit la boîte si besoin, et rend la scène partagée.
 *
 * L'import est dynamique : les 700 ko de three.js et de cannon-es ne doivent
 * pas peser sur le premier écran, qui n'a pas encore de dé à lancer.
 */
function acquireBox(host: HTMLElement): SharedBox {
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
    const box = new module.default(`#${DICE_HOST_ID}`, boxConfig(host));
    handle.current = box;

    await Promise.race([box.initialize(), expire(INIT_MS, 'dé 3D trop lent à démarrer')]);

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

function createWebglEngine(host: HTMLElement): WebglEngine {
  const dice = acquireBox(host);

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
}

/**
 * Pilote la scène du dé, du premier montage à la dernière image.
 *
 * Le hook ne lit qu'une chose de l'état global : `roll`. Un identifiant neuf
 * vaut un jet neuf, même à valeur identique — c'est ce qui fait qu'un 6 suivi
 * d'un 6 se voit deux fois.
 */
export function useDiceStage(): DiceStageView {
  const roll = useStore((state) => state.roll);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DiceEngine | null>(null);
  const cutRef = useRef<(() => void) | null>(null);

  const [mode, setMode] = useState<DiceMode>(() => detectMode());
  const [phase, setPhase] = useState<DicePhase>('idle');
  const [shot, setShot] = useState<DiceShot | null>(null);
  // Le tempo ne change pas en cours de session : on le fige au premier rendu
  // plutôt que de le relire à chaque jet.
  const [timing] = useState<StageTiming>(() =>
    stageTiming(prefersReducedMotion() ? REDUCED_TEMPO : 1),
  );

  // Montage du moteur 3D. Il vit tant que l'application vit : le premier jet ne
  // doit pas payer la construction d'une scène three.js.
  useEffect(() => {
    if (mode !== 'webgl') return;
    const host = hostRef.current;
    if (host === null) return;

    const { engine, ready } = createWebglEngine(host);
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
    if (roll === null) return;

    // On lit la partie au vol plutôt que de s'y abonner : le quadrant du siège
    // ne change pas en cours de jet, et s'y abonner relancerait l'animation à
    // chaque synchronisation.
    const camp = campAtSeat(useStore.getState().game, roll.seat);
    const next: DiceShot = {
      id: roll.id,
      seat: roll.seat,
      value: roll.value,
      rerollIndex: roll.rerollIndex,
      camp,
      spin: faceSpin(roll.value),
      from: tossFrom(roll.id),
      turns: tossTurns(roll.id),
      spinMs: timing.throwMs,
    };

    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, run: () => void): void => {
      timers.push(setTimeout(run, ms));
    };
    const clearAll = (): void => {
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
    };

    /** Le dé est posé : la valeur s'inscrit, puis tout s'efface. */
    const reveal = (): void => {
      clearAll();
      setPhase('reading');
      at(timing.readMs, () => setPhase('leaving'));
      at(timing.readMs + timing.leaveMs, () => {
        setPhase('idle');
        setShot(null);
      });
    };

    setShot(next);
    setPhase('throwing');
    void engineRef.current?.roll({ value: roll.value, camp });
    at(timing.throwMs, reveal);

    cutRef.current = () => {
      engineRef.current?.cut();
      // Le cube de repli se pose net ; le canevas 3D, lui, s'efface derrière la valeur.
      setShot((current) => (current === null ? current : { ...current, spinMs: 0 }));
      reveal();
    };

    return () => {
      clearAll();
      cutRef.current = null;
    };
  }, [roll, timing]);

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

  return { mode, phase, shot, timing, hostRef, cut };
}
