/**
 * Un pion de hêtre tourné, laqué et écaillé, et tout ce qui lui arrive.
 *
 * Le pion est découpé en groupes imbriqués, et c'est ce découpage qui rend les
 * animations fiables : le groupe extérieur ne fait que *se déplacer* (il suit
 * le point projeté que lui donne le plateau), le groupe intérieur ne fait que
 * *réagir* — sauter, basculer, tourner — autour du pied du pion. Le corps est
 * une image calculée une fois (`scripts/pions`) : un pion de bois éclairé par
 * la lucarne, pas un rond de couleur.
 *
 * Le point reçu est le **pied** du pion, déjà projeté : le calque des pions
 * n'est pas incliné, le pion est debout.
 */

import { motion, type Transition } from 'motion/react';
import { useEffect, useRef, type KeyboardEvent } from 'react';

import type { Point } from '@lutom/engine';

import { HOLD, SPRING, type Camp } from '../anim/tokens.js';
import { BOUTON, CHEVAUX } from '../grenier/sprites.gen.js';

/** Les évènements du moteur qui désignent un cheval précis. */
export type PawnAccentType =
  | 'pawn-out'
  | 'pawn-moved'
  | 'pawn-bounced'
  | 'pawn-captured'
  | 'pawn-home';

/** `id` vient du battement : il change à chaque fois, donc l'effet rejoue. */
export interface PawnAccent {
  id: number;
  type: PawnAccentType;
  /** Prise entre deux autres joueurs : le gag est joué plus court. */
  quick?: boolean;
}

export interface PawnProps {
  camp: Camp;
  point: Point;
  /** Rayon nominal du pion, en unités de plateau, perspective comprise. */
  radius: number;
  /** Conservé pour la compatibilité : le pion est toujours éclairé par la lucarne. */
  boardRotation: number;
  accent: PawnAccent | null;
  /** Ce cheval peut être joué maintenant : il appelle le clic. */
  playable: boolean;
  /** Cheval désigné par la souris ou le clavier : son trajet est en aperçu. */
  aimed: boolean;
  /** Cheval déjà rentré au centre. */
  home: boolean;
  /** Le quatrième cheval jaune, perdu : c'est un bouton du manteau de Mamie. */
  button?: boolean;
  label: string;
  /** `pion-<siège>-<cheval>`, pour que les tests de rendu désignent un pion précis. */
  testId: string;
  onPick?: (() => void) | undefined;
  onAim?: ((aimed: boolean) => void) | undefined;
}

/** Unités de plateau par unité du tour à bois, pour un rayon nominal donné. */
const TOUR_PAR_RAYON = 2.98;

export function Pawn({
  camp,
  point,
  radius,
  accent,
  playable,
  aimed,
  home,
  button = false,
  label,
  testId,
  onPick,
  onAim,
}: PawnProps) {
  // Le point d'où l'on vient, pour dessiner l'arc d'un cheval mangé ou sorti.
  // Motion n'expose pas la valeur courante d'un `animate` déclaratif ; on la retient.
  const previous = useRef(point);
  const from = previous.current;
  useEffect(() => {
    previous.current = point;
  });

  const type = accent?.type ?? null;
  const captured = type === 'pawn-captured';
  const out = type === 'pawn-out';

  // La prise tient dans son battement, un souffle de marge compris ; entre
  // deux autres joueurs, elle est jouée plus vite.
  const captureS = (Math.min(HOLD['pawn-captured'], 760) / 1000) * (accent?.quick === true ? 0.72 : 0.94);
  const outS = Math.min(HOLD['pawn-out'], 420) / 1000;

  const travel = captured
    ? {
        // Il bascule sur place, voit trente-six chandelles, puis repart à
        // l'écurie en cloche en tournant sur lui-même.
        x: [from.x, from.x, from.x, (from.x + point.x) / 2, point.x],
        y: [from.y, from.y, from.y, Math.min(from.y, point.y) - radius * 7, point.y],
      }
    : out
      ? { x: [from.x, (from.x + point.x) / 2, point.x], y: [from.y, Math.min(from.y, point.y) - radius * 4.2, point.y] }
      : { x: point.x, y: point.y };

  const travelTransition: Transition = captured
    ? { duration: captureS, times: [0, 0.2, 0.36, 0.62, 0.86], ease: ['linear', 'linear', 'easeOut', 'easeIn'] }
    : out
      ? { duration: outS, times: [0, 0.5, 1], ease: ['easeOut', 'easeIn'] }
      : SPRING.pawn;

  const interactive = playable && onPick !== undefined;
  const allure = type === 'pawn-moved' ? ' pion-galop' : '';

  const sprite = button ? BOUTON : CHEVAUX[camp.quadrant] ?? CHEVAUX[0];
  const unite = radius * TOUR_PAR_RAYON;
  const w = sprite === undefined ? radius * 2 : (sprite.w / sprite.ppu) * unite;
  const h = sprite === undefined ? radius * 2 : (sprite.h / sprite.ppu) * unite;
  const ancre = sprite === undefined ? radius : (sprite.anchor / sprite.ppu) * unite;

  return (
    <motion.g
      data-testid={testId}
      className={`pion${allure}${interactive ? ' pion-jouable' : ''}${home ? ' pion-rentre' : ''}`}
      animate={travel}
      transition={travelTransition}
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={label}
      onClick={interactive ? onPick : undefined}
      onKeyDown={(event: KeyboardEvent<SVGGElement>) => {
        if (!interactive || event.key !== 'Enter') return;
        event.preventDefault();
        onPick?.();
      }}
      onFocus={() => onAim?.(true)}
      onBlur={() => onAim?.(false)}
      onPointerEnter={() => onAim?.(true)}
      onPointerLeave={() => onAim?.(false)}
    >
      <title>{label}</title>

      {/* L'ombre de contact reste au sol : elle se resserre et pâlit quand le
          pion décolle, c'est elle qui fait lire le saut. */}
      <motion.ellipse
        key={accent === null ? 'ombre' : `ombre-${String(accent.id)}`}
        cx={0}
        cy={0}
        rx={radius * 1.18}
        ry={radius * 0.5}
        className="pion-ombre"
        initial={false}
        animate={
          type === 'pawn-moved'
            ? { scale: [1, 0.78, 1], opacity: [0.7, 0.42, 0.7] }
            : captured
              ? { scale: [1, 1, 0.5, 0.4, 1], opacity: [0.7, 0.7, 0.2, 0.15, 0.7] }
              : { scale: 1, opacity: 0.7 }
        }
        transition={
          type === 'pawn-moved'
            ? { duration: 0.13 }
            : captured
              ? { duration: captureS, times: [0, 0.36, 0.5, 0.75, 0.86] }
              : { duration: 0.2 }
        }
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      />

      {/* Le pion jouable se soulève et respire : on voit lequel prendre sans lire. */}
      <motion.g
        animate={playable ? { y: [0, -radius * 0.55, 0] } : { y: 0 }}
        transition={playable ? { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.15 }}
      >
        <motion.g
          key={accent === null ? 'still' : accent.id}
          initial={false}
          animate={reaction(type, radius, aimed)}
          transition={reactionTransition(type, captureS, outS)}
          style={{ originX: 0.5, originY: 1, transformBox: 'fill-box' }}
        >
          {sprite === undefined ? (
            <circle r={radius} fill={camp.color} />
          ) : (
            <image href={sprite.src} x={-w / 2} y={-ancre} width={w} height={h} preserveAspectRatio="none" />
          )}
          {home && <circle cx={0} cy={-h * 0.62} r={radius * 0.28} className="pion-etoile" />}
        </motion.g>
      </motion.g>

      {/* Trente-six chandelles : elles tournent au-dessus du pion renversé,
          et s'éteignent quand il s'envole. */}
      {captured && (
        <motion.g
          key={`chandelles-${String(accent?.id ?? 0)}`}
          className="chandelles"
          initial={{ opacity: 0, rotate: 0 }}
          animate={{ opacity: [0, 1, 1, 0], rotate: 240 }}
          transition={{ duration: captureS * 0.62, times: [0, 0.25, 0.8, 1], ease: 'linear' }}
          style={{ originX: 0.5, originY: 0.5 }}
        >
          {[0, 120, 240].map((angle) => (
            <text
              key={angle}
              x={Math.cos((angle * Math.PI) / 180) * radius * 1.5}
              y={-radius * 1.2 + Math.sin((angle * Math.PI) / 180) * radius * 0.55}
              fontSize={radius * 1.1}
              textAnchor="middle"
            >
              ✶
            </text>
          ))}
        </motion.g>
      )}

      {/* Cible de clic généreuse, au pied du pion et sur sa hauteur. */}
      {interactive && <rect x={-radius * 1.6} y={-h * 0.95} width={radius * 3.2} height={h * 1.1} fill="transparent" />}
    </motion.g>
  );
}

/** Ce que fait le corps du pion, par évènement. */
function reaction(type: PawnAccentType | null, radius: number, aimed: boolean) {
  switch (type) {
    case 'pawn-moved':
      // Un pas : un petit bond, et un appui à l'atterrissage.
      return { y: [0, -radius * 1.25, 0, 0], scaleY: [1, 1.06, 0.88, 1], scaleX: [1, 0.96, 1.08, 1], rotate: 0 };
    case 'pawn-out':
      return { y: 0, scaleY: [1, 1.1, 0.84, 1], scaleX: [1, 0.94, 1.12, 1], rotate: 0 };
    case 'pawn-bounced':
      // Le demi-tour au centre : il hésite avant de redescendre.
      return { rotate: [0, -16, 13, -7, 0], y: [0, -radius * 1.4, 0, -radius * 0.4, 0] };
    case 'pawn-captured':
      // Bousculé, il tombe sur le flanc ; il part en vrille ; il se pose et tangue.
      return { rotate: [0, 100, 92, 452, 348, 368, 360], scaleY: [1, 1, 1, 1, 0.82, 1.04, 1] };
    case 'pawn-home':
      return { y: [0, -radius * 2.4, 0], scale: [1, 1.25, 1], rotate: [0, 360, 360] };
    default:
      return { y: 0, rotate: 0, scale: aimed ? 1.1 : 1, scaleX: 1, scaleY: 1 };
  }
}

function reactionTransition(type: PawnAccentType | null, captureS: number, outS: number): Transition {
  switch (type) {
    case 'pawn-moved':
      return { duration: 0.14, times: [0, 0.5, 0.78, 1], ease: 'easeOut' };
    case 'pawn-out':
      return { duration: outS, times: [0, 0.4, 0.9, 1] };
    case 'pawn-bounced':
      return { duration: 0.4, ease: 'easeOut' };
    case 'pawn-captured':
      return { duration: captureS, times: [0, 0.18, 0.36, 0.84, 0.9, 0.95, 1], ease: 'easeOut' };
    case 'pawn-home':
      return { duration: 0.5, ease: 'easeOut' };
    default:
      return SPRING.badge;
  }
}
