/**
 * Le temps qui reste au tour, sur l'horloge du serveur.
 *
 * `turnDeadline` est exprimé dans l'horloge du serveur : on ne le compare
 * jamais à `Date.now()` brut, mais à une heure locale corrigée du décalage
 * mesuré une fois pour toutes. Une machine réglée dix minutes en avance
 * afficherait sinon un tour déjà perdu.
 *
 * Le remplissage est confié à une seule transition linéaire, pas à une boucle
 * de rendu : rien ne s'anime en JavaScript ici, et un onglet en arrière-plan ne
 * consomme rien.
 */

import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

import { remainingTurnMs } from '../lib/store.js';

export interface TimerBarProps {
  /** Échéance dans l'horloge du serveur, `null` hors tour. */
  deadline: number | null;
  /** Décalage `serverNow - clientNow` mesuré par le store. */
  offset: number | null;
  totalMs: number;
  accent: string;
  label: string;
  height?: number;
  /**
   * Le tour est affiché mais le joueur ne peut pas encore agir : la barre se
   * tient pleine, immobile. Elle part quand l'affichage a rattrapé le serveur,
   * c'est-à-dire quand le serveur arme réellement l'échéance.
   */
  waiting?: boolean;
}

/** En deçà, le tour devient pressant et la barre vire au rouge. */
const URGENT_MS = 6_000;

export function TimerBar({
  deadline,
  offset,
  totalMs,
  accent,
  label,
  height = 5,
  waiting = false,
}: TimerBarProps) {
  // L'instant de référence se recale à chaque échéance : figé au montage, il
  // ferait croire à des tours de plus en plus longs.
  const remaining = useMemo(
    () => (waiting ? totalMs : remainingTurnMs(deadline, offset, Date.now())),
    [deadline, offset, waiting, totalMs],
  );
  const [urgent, setUrgent] = useState(remaining <= URGENT_MS);

  useEffect(() => {
    if (waiting) {
      setUrgent(false);
      return;
    }
    setUrgent(remaining <= URGENT_MS);
    if (remaining <= URGENT_MS) return;
    const timer = setTimeout(() => setUrgent(true), remaining - URGENT_MS);
    return () => clearTimeout(timer);
  }, [remaining, waiting]);

  const ratio = totalMs > 0 ? Math.min(1, remaining / totalMs) : 0;

  return (
    <div
      className="carved w-full overflow-hidden rounded-full"
      style={{ height }}
      role="timer"
      aria-label={label}
    >
      <motion.div
        // La clé porte l'échéance : chaque nouveau tour repart plein.
        key={waiting ? 'attente' : (deadline ?? 'idle')}
        className="h-full rounded-full"
        style={{ background: urgent ? 'var(--danger)' : accent }}
        // La largeur plutôt qu'une échelle : `reducedMotion` neutralise les
        // transformations, et un décompte figé vaudrait moins que pas de barre.
        initial={{ width: `${String(ratio * 100)}%` }}
        animate={{ width: waiting ? '100%' : '0%' }}
        transition={waiting ? { duration: 0 } : { duration: remaining / 1000, ease: 'linear' }}
      />
    </div>
  );
}
