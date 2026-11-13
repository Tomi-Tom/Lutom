/**
 * Jetons partagés du client : couleurs de camp, ressorts, temps de lecture.
 *
 * Un seul fichier pour deux familles de constantes qui doivent rester
 * d'accord. Les ressorts disent *comment* une chose bouge ; `HOLD` dit combien
 * de temps l'étape reste à l'écran avant que la suivante ne s'applique. Une
 * capture animée sur 600 ms mais tenue 200 ms serait coupée en plein vol : les
 * deux valeurs se relisent donc côte à côte.
 *
 * Les pauses ne sont pas de la décoration. Un cheval mangé, un rebond, un
 * troisième 6 sont des informations, et une information qu'on n'a pas eu le
 * temps de lire passe pour un bug.
 */

import { PACE, type GameEvent, type RoomOptions } from '@lutom/engine';
import type { Transition } from 'motion/react';

/**
 * Les quatre camps, dans l'ordre des quadrants du plateau (R12).
 *
 * Le rendu du plateau, les pastilles du salon et les bannières lisent tous
 * cette table : une couleur de camp ne doit exister qu'en un exemplaire.
 */
export interface Camp {
  /** Index de quadrant, tel que le moteur le distribue. */
  quadrant: number;
  label: string;
  /** Libellé court, d'un mot : il tient sur une ligne dans un panneau de siège. */
  short: string;
  /** Laque du pion, pleine lumière. */
  color: string;
  /** Même laque, assombrie : ombres, socles, bordures. */
  shade: string;
  /** Halo diffus, pour les surbrillances sans contour. */
  glow: string;
  /** Encre lisible posée *sur* la couleur du camp. */
  ink: string;
  /**
   * La couleur du camp **posée sur la tôle** : étiquettes, traits des cases.
   * La laque pleine ne tient pas sur la crème (jaune 1,4:1, vert 2,8:1) ;
   * celle-ci tient 4,5:1 même au bord le plus sombre de la tôle.
   */
  onTole: string;
  /** La couleur du camp écrite sur l'ardoise sombre (panneaux) : le bleu roi n'y faisait que 2,5:1. */
  onArdoise: string;
  /** Motif de casaque, second repère que la couleur (daltonisme rouge-vert). */
  motif: 'bande' | 'etoile' | 'echarpe' | 'pois';
}

export const CAMPS: readonly Camp[] = [
  { quadrant: 0, label: 'Vermillon', short: 'Vermillon', color: '#d8452f', shade: '#8f2a1a', glow: 'rgb(216 69 47 / 0.45)', ink: '#fff4ef', onTole: '#8f2a1a', onArdoise: '#f08a72', motif: 'bande' },
  { quadrant: 1, label: 'Bleu roi', short: 'Bleu', color: '#2a5cc7', shade: '#1a3a88', glow: 'rgb(42 92 199 / 0.45)', ink: '#f0f6ff', onTole: '#1a3a88', onArdoise: '#8fb0f5', motif: 'etoile' },
  { quadrant: 2, label: 'Vert prairie', short: 'Vert', color: '#2e9e5b', shade: '#166134', glow: 'rgb(46 158 91 / 0.45)', ink: '#f0fff5', onTole: '#166134', onArdoise: '#5fd08e', motif: 'echarpe' },
  { quadrant: 3, label: 'Jaune paille', short: 'Jaune', color: '#f0c21f', shade: '#9a7d06', glow: 'rgb(240 194 31 / 0.45)', ink: '#2a1a05', onTole: '#6e5200', onArdoise: '#f0c21f', motif: 'pois' },
];

/**
 * Le laiton, en deux valeurs, une par fond.
 *
 * Un accent ne s'emploie pas sur deux fonds : le même jaune donne 6,3:1 sur
 * l'ardoise et 2,1:1 sur la tôle crème, et c'est le défaut que Tartopom a
 * payé. `contraste.test.ts` tient les deux valeurs à leur seuil, chacune sur
 * le sien. Elles sont jumelles de `--laiton-sur-ardoise` et
 * `--laiton-sur-tole` dans `styles.css` : les deux tables se modifient
 * ensemble, comme celle des camps juste au-dessus.
 */
export const LAITON_SUR_ARDOISE = '#f5cc6b';
export const LAITON_SUR_TOLE = '#8a5a12';

/**
 * La tôle du plateau, du centre clair au bord le plus sombre du dégradé
 * (`#lutom-plate` dans `Board.tsx`). Les contrastes se vérifient sur le
 * bord : c'est là que court le circuit.
 */
export const TOLE_CLAIRE = '#f2e7cf';
export const TOLE_SOMBRE = '#ddc9a0';

/** L'encre du plateau : contour des chevaux, anneau du cheval jouable, case offerte. */
export const ENCRE_SUR_TOLE = '#10181f';

/** Le danger posé sur la tôle (prise possible) : le vermillon pur n'y fait que 2,7:1. */
export const DANGER_SUR_TOLE = '#8f2a1a';

/** Trait d'une case hors jeu (quadrant sans joueur). */
export const TRAIT_NEUTRE = '#6b6250';

/** Teinte d'une case du circuit : la couleur du camp, à cette opacité sur la tôle. */
export const TEINTE_CASE = 0.32;

/** Camp d'un quadrant. Hors bornes, on renvoie le rouge plutôt que de casser le rendu. */
export function campOf(quadrant: number): Camp {
  const camp = CAMPS[quadrant];
  if (camp === undefined) {
    const fallback = CAMPS[0];
    if (fallback === undefined) throw new RangeError('Table des camps vide');
    return fallback;
  }
  return camp;
}

export const SPRING = {
  /** Saut d'un cheval d'une case à la suivante. Raide : un pion claque, il ne flotte pas. */
  pawn: { type: 'spring', stiffness: 620, damping: 26, mass: 0.6 },
  /** Retour d'un cheval mangé à son écurie : plus long, on doit voir d'où il vient. */
  capture: { type: 'spring', stiffness: 220, damping: 24 },
  /** Entrée d'un panneau qui prend l'attention. */
  panel: { type: 'spring', stiffness: 260, damping: 24 },
  /** Apparition d'un badge, d'une pastille, d'un compteur. */
  badge: { type: 'spring', stiffness: 460, damping: 20 },
  /** Bascule d'une case à cocher. */
  toggle: { type: 'spring', stiffness: 700, damping: 32 },
  /** Le dé qui se pose et la valeur qui s'affiche. */
  dice: { type: 'spring', stiffness: 340, damping: 18 },
} satisfies Record<string, Transition>;

/**
 * Temps d'affichage d'un pas de trajet, en millisecondes.
 *
 * Le tempo vit dans le moteur (`@lutom/engine`, `pacing.ts`) : le serveur et la
 * file d'affichage comptent les mêmes battements. Ces deux tables n'en sont que
 * des lectures, pour les signatures qui doivent tenir dans leur battement.
 */
export const STEP_MS = PACE.step;

/**
 * Temps de lecture de chaque évènement du moteur, en millisecondes : durée
 * totale du battement, telle que `eventHoldsMs` la donne (premier lancer, prise
 * impact compris). La table est exhaustive par construction.
 */
export const HOLD: Record<GameEvent['type'], number> = {
  'dice-rolled': PACE.roll,
  'pawn-out': PACE.out,
  'pawn-moved': PACE.arrive,
  'pawn-bounced': PACE.bounce,
  'pawn-captured': PACE.captureImpact + PACE.captureReturn,
  'pawn-home': PACE.home,
  'extra-turn': PACE.extraTurn,
  'turn-cancelled': PACE.cancelled,
  'turn-passed': PACE.passed,
  'game-end': PACE.gameEnd,
};

/** Durée de vie d'un message éphémère, en millisecondes. */
/**
 * La cloche de départ, en millisecondes.
 *
 * Trois durées séparées parce qu'elles sont trois mouvements — l'entrée de la
 * cloche, son balancement, la bascule de la barrière — mais **une seule
 * contrainte** : elles vivent toutes dans le battement de `pawn-out`, et ce
 * battement les démonte à son terme, qu'elles soient finies ou non.
 *
 * C'est ce qui manquait : écrite pour 720 ms de balancement dans un battement
 * de 380, la cloche disparaissait à mi-course et à demi transparente. Elle
 * était dans le DOM — le test de rendu la trouvait — et invisible à l'écran.
 * `anim/signatures.test.ts` tient désormais les deux bouts ensemble.
 */
export const CLOCHE_ENTREE_MS = 90;
export const CLOCHE_BALANCEMENT_MS = 260;
export const CLOCHE_BARRIERE_MS = 340;

export const NOTICE_MS = 3600;
/** Durée de vie d'une bannière d'annonce. */
export const ANNOUNCEMENT_MS = 2000;

/**
 * Délai avant relance automatique quand le joueur ne fait rien.
 *
 * La table ne doit jamais s'arrêter de vivre : au bout de six secondes, le dé
 * part tout seul. C'est bien avant le dépassement de temps du serveur, donc
 * personne ne perd son tour pour avoir hésité.
 */
export const AUTO_ROLL_MS = 6000;

/**
 * Délai avant qu'un coup unique ne se joue tout seul.
 *
 * Assez pour voir le dé se poser et comprendre pourquoi ce cheval-là part,
 * assez court pour qu'on n'ait pas le temps de vouloir cliquer.
 */
export const AUTO_MOVE_MS = 400;

/**
 * Tempo appliqué quand le système demande moins de mouvement.
 *
 * On ne supprime pas les étapes — l'ordre des évènements resterait
 * incompréhensible — on les raccourcit fortement.
 */
export const REDUCED_TEMPO = 0.25;

/** Vrai si le système demande de limiter les animations. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Libellé et explication de chacune des neuf variantes (R101). */
export interface OptionCopy {
  id: keyof RoomOptions;
  label: string;
  /** Une phrase, à l'indicatif, qui dit ce que la case change réellement. */
  hint: string;
}

/**
 * Les neuf variantes, dans l'ordre d'affichage du salon.
 *
 * Les libellés sont ceux du barème des règles, au mot près : le salon, les
 * règles et le moteur doivent nommer la même chose de la même façon.
 */
export const OPTION_COPY: readonly OptionCopy[] = [
  {
    id: 'rebond',
    label: 'Rebond à l’arrivée',
    hint: 'Un cheval qui dépasse le centre ne reste pas bloqué : il repart en arrière du surplus, dans son échelle.',
  },
  {
    id: 'troisEssais',
    label: 'Trois lancers si tout est à l’écurie',
    hint: 'Quand aucun de vos chevaux n’est en piste, vous lancez jusqu’à trois fois pour tenter d’en sortir un.',
  },
  {
    id: 'sortie1ou6',
    label: 'Sortir avec un 1 ou un 6',
    hint: 'Le 1 ouvre l’écurie comme le 6, mais sans faire rejouer : les parties démarrent beaucoup plus vite.',
  },
  {
    id: 'barrage',
    label: 'Barrage : 2 chevaux forment un mur',
    hint: 'Deux chevaux d’une même couleur peuvent partager une case : aucun adversaire ne passe ni ne les mange.',
  },
  {
    id: 'aucunSaut',
    label: 'Interdit de sauter par-dessus un cheval',
    hint: 'Toutes les cases traversées doivent être libres, alliées comprises. Les embouteillages deviennent redoutables.',
  },
  {
    id: 'sortieProtegee',
    label: 'Case de sortie protégée',
    hint: 'Les cases de départ des couleurs en jeu sont des refuges : un adversaire ne peut ni s’y arrêter ni y manger.',
  },
  {
    id: 'deuxChevaux',
    label: 'Partie courte : 2 chevaux',
    hint: 'Chaque joueur ne mène que deux chevaux au lieu de quatre. Idéal pour une partie entre deux plats.',
  },
  {
    id: 'victoireUnCheval',
    label: 'Victoire au premier cheval rentré',
    hint: 'Le premier cheval arrivé au centre gagne la partie, sans attendre les autres.',
  },
  {
    id: 'escalierAuChiffre',
    label: 'Escalier au chiffre',
    hint: 'Arrêt pile au pied de l’échelle, puis chaque marche avec son chiffre (1, 2… 6) et un 6 pour le centre. La fin de partie s’allonge nettement.',
  },
];

/**
 * Raison pour laquelle une variante est indisponible, `null` si elle l'est.
 *
 * L'exclusion vit ici, à côté des libellés, pour que l'infobulle et le grisage
 * dérivent du même test — et jamais de deux conditions écrites séparément.
 * Le moteur refuse le couple de son côté (R138, R131) : ceci n'est que la
 * traduction lisible de son refus.
 */
export function optionBlockedBy(id: keyof RoomOptions, options: RoomOptions): string | null {
  if (id === 'aucunSaut' && options.barrage) {
    return 'Incompatible avec « Barrage » : un mur de deux chevaux suppose justement qu’on saute par-dessus les autres.';
  }
  if (id === 'barrage' && options.aucunSaut) {
    return 'Incompatible avec « Interdit de sauter » : les deux règles se contredisent sur la case occupée.';
  }
  return null;
}
