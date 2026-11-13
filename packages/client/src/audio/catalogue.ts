/**
 * Le jeu de sons de la table, tel que Tom l'a choisi à l'oreille (13 nov.).
 *
 * Recopié de `public/sounds/manifeste.json` (le pack livré avec ses licences)
 * pour ne pas charger un JSON de plus au premier geste : chaque moment du jeu,
 * ses prises (fichier, gain conseillé en dB) et l'écart de hauteur toléré.
 * Tous les fichiers existent en `.ogg` (Opus) et en `.m4a` (AAC, repli Safari).
 * `catalogue.test.ts` vérifie que les deux tables disent la même chose.
 */

export type Moment =
  | 'de-secoue'
  | 'de-jete'
  | 'pas'
  | 'pion-pose'
  | 'sortie'
  | 'prise'
  | 'boing'
  | 'six'
  | 'escalier'
  | 'arrive'
  | 'victoire'
  | 'ambiance';

export interface FicheMoment {
  /** Les prises du moment : nom de fichier sans extension, gain conseillé en dB. */
  fichiers: readonly (readonly [string, number])[];
  /** Variation aléatoire de hauteur, en pourcents (0 : joué tel quel). */
  hauteurPct: number;
  boucle?: boolean;
}

export const CATALOGUE: Record<Moment, FicheMoment> = {
  'de-secoue': { fichiers: [['de-secoue-1', -2.9], ['de-secoue-2', 3.3], ['de-secoue-3', -11.7]], hauteurPct: 4 },
  'de-jete': { fichiers: [['de-jete-1', 2.9], ['de-jete-2', 1.2], ['de-jete-3', 2.2]], hauteurPct: 4 },
  pas: { fichiers: [['pas', -5.3]], hauteurPct: 0 },
  'pion-pose': { fichiers: [['pion-pose', -4.7]], hauteurPct: 3 },
  sortie: { fichiers: [['sortie', 2.1]], hauteurPct: 3 },
  prise: { fichiers: [['prise-1', -3.5], ['prise-2', 6.0]], hauteurPct: 3 },
  boing: { fichiers: [['boing', -10.8]], hauteurPct: 3 },
  six: { fichiers: [['six', -13.9]], hauteurPct: 0 },
  escalier: { fichiers: [['escalier', -13.3]], hauteurPct: 0 },
  arrive: { fichiers: [['arrive', -14.0]], hauteurPct: 0 },
  victoire: { fichiers: [['victoire', -0.3]], hauteurPct: 0 },
  ambiance: { fichiers: [['ambiance', -15.0]], hauteurPct: 0, boucle: true },
};

/** Les sons qui servent dans la seconde : chargés d'abord. */
export const PRIORITAIRES: readonly Moment[] = ['de-secoue', 'de-jete', 'pas', 'pion-pose', 'sortie'];

/** Le pas monte de 2 % à chaque case du trajet : le pion « grimpe » vers sa case. */
export const PROGRESSION_PAS = 1.02;

/** Le « boing » de la prise arrive 80 ms après le choc. */
export const DECALAGE_BOING_S = 0.08;
