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
}

/** En deçà, le tour devient pressant et la barre vire au rouge. */
const URGENT_MS = 8_000;

export function TimerBar({
  deadline,
  offset,
  totalMs,
  accent,
  label,
  height = 5,
}: TimerBarProps) {
  // L'instant de référence se recale à chaque échéance : figé au montage, il
  // ferait croire à des tours de plus en plus longs.
  const remaining = useMemo(
    () => remainingTurnMs(deadline, offset, Date.now()),
    [deadline, offset],
  );
  const [urgent, setUrgent] = useState(remaining <= URGENT_MS);

  useEffect(() => {
    setUrgent(remaining <= URGENT_MS);
    if (remaining <= URGENT_MS) return;
    const timer = setTimeout(() => setUrgent(true), remaining - URGENT_MS);
    return () => clearTimeout(timer);
  }, [remaining]);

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
        key={deadline ?? 'idle'}
        className="h-full rounded-full"
        style={{ background: urgent ? 'var(--danger)' : accent }}
        // La largeur plutôt qu'une échelle : `reducedMotion` neutralise les
        // transformations, et un décompte figé vaudrait moins que pas de barre.
        initial={{ width: `${String(ratio * 100)}%` }}
        animate={{ width: '0%' }}
        transition={{ duration: remaining / 1000, ease: 'linear' }}
      />
    </div>
  );
}
