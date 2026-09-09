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
