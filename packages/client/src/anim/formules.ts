/**
 * Les trois formules du salon.
 *
 * Le rapport (docs/refonte/audits/lutom.md, section D) : « Les huit
 * variantes ne sont pas huit interrupteurs égaux » — trois cartes, chacune
 * annonçant sa durée mesurée (tâche 4.1 pour « courte », qui EST
 * `DEFAULT_OPTIONS`) ; le détail des huit variantes reste accessible
 * derrière « Régler à la main » (tâche 5.4).
 *
 * Durées remesurées le 13 nov. 2026 (`_suivi/scripts-audit/lutom-corr/
 * duree-apres.mts`, tempo de `engine/src/pacing.ts`), médianes de 2 à 4
 * joueurs humains : Course courte 4,2 / 6,3 / 8,4 min, Chez nous
 * 4,0 / 5,9 / 7,9 min. Avec des robots, un peu moins.
 *
 * Classique : escalier au chiffre activé (décision de Tom, 13 nov. 2026),
 * remesuré à 20,5 / 41,5 / 71,3 min (robots : 18 / 35 / 58 min), contre
 * 14,5 / 24,8 / 37,4 min à l'addition.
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
    duree: '20 à 70 min',
    hint: 'Les quatre chevaux de chacun doivent rentrer, et l’escalier se monte au chiffre : 1, 2… 6, puis un 6 pour le centre. La partie de famille, jusqu’au dernier cheval.',
    options: { ...DEFAULT_OPTIONS, victoireUnCheval: false, escalierAuChiffre: true },
  },
  {
    id: 'courte',
    nom: 'Course courte',
    duree: '4 à 8 min',
    hint: 'Le premier cheval rentré gagne la partie : on ne traîne pas à faire rentrer les trois autres.',
    options: { ...DEFAULT_OPTIONS },
  },
  {
    id: 'chezNous',
    nom: 'Chez nous',
    duree: '~4 min à deux',
    hint: 'Deux chevaux chacun, premier rentré gagnant, et le 1 ouvre l’écurie comme le 6 : on sort vite, on joue tout de suite.',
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
