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

import type { GameEvent, RoomOptions } from '@lutom/engine';
import type { Transition } from 'motion/react';

/**
 * Les quatre camps, dans l'ordre des quadrants du plateau (R12).
 *
 * Les encres de la boîte du grenier : rouge, bleu, vert, jaune d'imprimerie,
 * passés au soleil de la lucarne. Le rendu du plateau, les fiches, le salon et
 * les bannières lisent tous cette table : une couleur de camp ne doit exister
 * qu'en un exemplaire.
 *
 * La couleur n'est jamais seule : chaque camp a aussi ses **filets** de hêtre
 * tournés dans la laque du pion (aucun, un, deux, trois), repris sur les
 * fiches — le compte se lit sans distinguer le rouge du vert.
 */
export interface Camp {
  /** Index de quadrant, tel que le moteur le distribue. */
  quadrant: number;
  label: string;
  /** Laque du pion, pleine lumière. */
  color: string;
  /** Même laque, assombrie : ombres, socles, bordures. */
  shade: string;
  /** Halo diffus, pour les surbrillances sans contour. */
  glow: string;
  /** Encre lisible posée *sur* la couleur du camp. */
  ink: string;
  /** Couleur du camp lisible *sur le papier* (texte, trait). */
  onPaper: string;
  /** Nombre de filets de hêtre sur le pion : le repère qui ne dépend pas de la couleur. */
  filets: number;
}

export const CAMPS: readonly Camp[] = [
  { quadrant: 0, label: 'Rouge', color: '#B8432F', shade: '#7E2A1D', glow: 'rgb(184 67 47 / 0.4)', ink: '#FBF1DE', onPaper: '#9E3524', filets: 0 },
  { quadrant: 1, label: 'Bleu', color: '#2F5E92', shade: '#1D3D63', glow: 'rgb(47 94 146 / 0.4)', ink: '#FBF1DE', onPaper: '#2A5585', filets: 1 },
  { quadrant: 2, label: 'Vert', color: '#3E8048', shade: '#28562F', glow: 'rgb(62 128 72 / 0.4)', ink: '#FBF1DE', onPaper: '#2F6A39', filets: 2 },
  { quadrant: 3, label: 'Jaune', color: '#D9A82E', shade: '#9A7419', glow: 'rgb(217 168 46 / 0.45)', ink: '#2B2620', onPaper: '#7E5E12', filets: 3 },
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
 * `path` peut compter jusqu'à six cases, plus la descente d'un rebond : à ce
 * rythme le plus long trajet tient sous une seconde et demie, ce qui reste
 * dans le tempo d'un jeu de plateau vif.
 */
export const STEP_MS = 115;

/**
 * Temps de lecture de chaque évènement du moteur, en millisecondes.
 *
 * La table est exhaustive par construction : ajouter un évènement au moteur
 * cesse de compiler tant qu'on ne lui a pas donné son temps de pose.
 */
export const HOLD: Record<GameEvent['type'], number> = {
  // Sortie, prise, arrivée et victoire suivent le tempo partagé avec le
  // serveur (`engine/src/pacing.ts`, PACE) : la table attend la fin de leur
  // mise en scène — la prise comique et les fêtes plein écran y tiennent.
  /**
   * Le dé doit rouler, s'immobiliser, **puis se laisser lire**.
   *
   * 760 ms paraissaient suffisants tant qu'on comptait la pose entière ; mais le
   * roulement en consomme la moitié, et il ne restait qu'un tiers de seconde
   * avec la face visible — le temps de comprendre que le dé s'est arrêté, il
   * avait disparu. Le joueur ne relit pas un dé : il le voit ou il l'a raté.
   *
   * D'où les 1 500 ms — et d'où les 12,4 minutes par partie pendant lesquelles
   * la table était floutée par le voile du dé. Le voile est parti (tâche 5.7),
   * le dé roule dans son coin et le plateau reste lisible : la pose n'a donc
   * plus à couvrir une scène qui prend l'écran, seulement à laisser lire un
   * chiffre. Elle suit désormais la mise en scène, 700 ms, plus la marge de
   * lecture qui empêche un lancer de chasser le précédent.
   */
  'dice-rolled': 780,
  /** Un cheval qui sort jaillit de l'écurie : bref, mais visible. */
  'pawn-out': 450,
  /** Pause d'arrivée, une fois le dernier pas du trajet joué. */
  'pawn-moved': 220,
  /** Le demi-tour au centre mérite qu'on s'arrête dessus. */
  'pawn-bounced': 420,
  /** Se faire manger est l'évènement le plus violent du jeu. */
  'pawn-captured': 770,
  /** Un cheval rentré, c'est un quart de la victoire. */
  'pawn-home': 900,
  /** « Vous rejouez » : l'information change ce que le joueur doit faire. */
  'extra-turn': 480,
  /** Coup annulé au troisième 6 : sans pause, on croit à un bug. */
  'turn-cancelled': 950,
  /** Main passée faute de coup jouable. */
  'turn-passed': 520,
  /** Fin de partie : on tient l'écran avant le tableau final. */
  'game-end': 1400,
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
