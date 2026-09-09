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
