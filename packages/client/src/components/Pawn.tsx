/**
 * Un cheval laqué, et tout ce qui lui arrive.
 *
 * Le pion est découpé en trois groupes imbriqués, et c'est ce découpage qui
 * rend les animations fiables : le groupe extérieur ne fait que *se déplacer*,
 * le groupe intérieur ne fait que *réagir* (tourner, gonfler) autour de son
 * propre centre, et les corps sont dessinés centrés sur l'origine. Un seul
 * groupe qui ferait les deux aurait une boîte englobante mouvante, donc un
 * centre de rotation qui glisse à chaque effet.
 */

import { motion, type Transition } from 'motion/react';
import { useEffect, useRef, type KeyboardEvent } from 'react';

import type { Point } from '@lutom/engine';

import { DANGER_SUR_TOLE, ENCRE_SUR_TOLE, SPRING, type Camp } from '../anim/tokens.js';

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
}

export interface PawnProps {
  camp: Camp;
  point: Point;
  radius: number;
  /** Rotation du plateau, compensée pour que la lumière tombe toujours d'en haut. */
  boardRotation: number;
  accent: PawnAccent | null;
  /** Ce cheval peut être joué maintenant : il appelle le clic. */
  playable: boolean;
  /** Cheval désigné par la souris ou le clavier : son trajet est en aperçu. */
  aimed: boolean;
  /** Cheval déjà rentré au centre : il a fini, il porte sa couronne. */
  home: boolean;
  label: string;
  /** `pion-<siège>-<cheval>`, pour que les tests de rendu désignent un pion précis. */
  testId: string;
  onPick?: (() => void) | undefined;
  onAim?: ((aimed: boolean) => void) | undefined;
}

/** Réaction du corps du pion, par évènement. Tout est en une demi-seconde au plus. */
const REACTION: Record<PawnAccentType, { animate: Record<string, number[]>; duration: number }> = {
  // Il jaillit de l'écurie : on part petit, on dépasse, on retombe.
  'pawn-out': { animate: { scale: [0.3, 1.3, 1] }, duration: 0.34 },
  // Un pas de plus : un appui bref, sinon six cases feraient six sautillements.
  'pawn-moved': { animate: { scale: [1, 1.16, 1] }, duration: 0.11 },
  // Le demi-tour au centre : le cheval hésite avant de redescendre.
  'pawn-bounced': { animate: { rotate: [0, -16, 13, -7, 0], scale: [1, 1.16, 1, 1.06, 1] }, duration: 0.4 },
  // Mangé : il part en vrille, c'est l'évènement le plus violent du jeu.
  'pawn-captured': { animate: { rotate: [0, 220, 360], scale: [1, 1.4, 0.85, 1] }, duration: 0.55 },
  // Rentré : il se pose au centre en s'annonçant.
  'pawn-home': { animate: { scale: [1, 1.55, 0.95, 1] }, duration: 0.5 },
};

export function Pawn({
  camp,
  point,
  radius,
  boardRotation,
  accent,
  playable,
  aimed,
  home,
  label,
  testId,
  onPick,
  onAim,
}: PawnProps) {
  // Le point d'où l'on vient, pour dessiner l'arc d'un cheval mangé. Motion
  // n'expose pas la valeur courante d'un `animate` déclaratif ; on la retient.
  const previous = useRef(point);
  const from = previous.current;
  useEffect(() => {
    previous.current = point;
  });

  const captured = accent?.type === 'pawn-captured';
  const reaction = accent === null ? null : REACTION[accent.type];

  // Un cheval mangé traverse le plateau : en ligne droite il aurait l'air de
  // glisser dessous, l'arc dit qu'on le renvoie à l'écurie.
  const travel = captured
    ? {
        x: [from.x, (from.x + point.x) / 2, point.x],
        y: [from.y, Math.min(from.y, point.y) - radius * 5.5, point.y],
      }
    : { x: point.x, y: point.y };

  const travelTransition: Transition = captured
    ? { duration: 0.55, times: [0, 0.5, 1], ease: 'easeInOut' }
    : SPRING.pawn;

  const interactive = playable && onPick !== undefined;

  // L'allure que le pion porte dans sa classe. Elle est là plutôt que dans le
  // seul `animate` parce que c'est la feuille de style qui tient le sol —
  // l'ombre qui se resserre à l'atterrissage — et parce qu'une classe se
  // vérifie au rendu, ce qu'un ressort ne fait pas.
  const allure = accent?.type === 'pawn-moved' ? ' pion-galop' : '';

  return (
    <motion.g
      data-testid={testId}
      className={`pion${allure}`}
      animate={travel}
      transition={travelTransition}
      style={{ cursor: interactive ? 'pointer' : 'default' }}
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

      {/* L'ombre portée est ce qui décolle le pion du carton. Elle vit hors du
          groupe qui tourne : une ombre qui pivote avec l'objet n'est plus une
          ombre, c'est un autocollant. */}
      <motion.ellipse
        cx={0}
        cy={radius * 0.62}
        rx={radius * 0.98}
        ry={radius * 0.42}
        fill="rgb(24 10 3 / 0.42)"
        animate={{ scale: captured ? [1, 0.55, 1] : 1, opacity: captured ? [0.42, 0.16, 0.42] : 0.42 }}
        transition={travelTransition}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      />

      {/* Halo d'appel du cheval jouable : il respire tant qu'on ne l'a pas joué.
          Deux couches — une nappe de couleur et un anneau net — parce qu'un
          simple contour se perd sur un plateau déjà très coloré. */}
      {playable && (
        <>
          <motion.circle
            cx={0}
            cy={0}
            r={radius * 1.75}
            fill={camp.glow}
            animate={{ opacity: [0.25, 0.7, 0.25], scale: [0.86, 1.12, 0.86] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          />
          <motion.circle
            cx={0}
            cy={0}
            r={radius * 1.55}
            fill="none"
            // Encre, pas laiton : le laiton d'ardoise faisait 1,25:1 sur la tôle.
            stroke={ENCRE_SUR_TOLE}
            strokeWidth={0.55}
            animate={{ opacity: [0.55, 1, 0.55], scale: [0.94, 1.14, 0.94] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          />
        </>
      )}

      {/* Onde de choc : elle naît au moment où l'évènement se produit et meurt
          avant le battement suivant. La clé la fait renaître à chaque fois. */}
      {accent !== null && accent.type !== 'pawn-moved' && (
        <motion.circle
          // Préfixée : l'éclat d'arrivée, plus bas, se sert du même identifiant
          // et deux frères ne peuvent pas porter la même clé.
          key={`wave-${String(accent.id)}`}
          cx={0}
          cy={0}
          fill="none"
          stroke={accent.type === 'pawn-captured' ? DANGER_SUR_TOLE : camp.onTole}
          strokeWidth={0.5}
          initial={{ r: radius * 0.7, opacity: 0.95 }}
          animate={{ r: radius * 3.4, opacity: 0 }}
          transition={{ duration: 0.55, ease: 'easeOut' }}
        />
      )}

      {/* L'éclat de l'arrivée : quatre rayons qui s'ouvrent. Rentrer un cheval
          est le seul geste irréversible du jeu, il mérite plus qu'un halo. */}
      {accent?.type === 'pawn-home' && (
        <motion.g
          key={`spark-${String(accent.id)}`}
          initial={{ scale: 0.2, opacity: 1, rotate: 0 }}
          animate={{ scale: 2.6, opacity: 0, rotate: 90 }}
          transition={{ duration: 0.62, ease: 'easeOut' }}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        >
          {[0, 45, 90, 135].map((angle) => (
            <rect
              key={angle}
              x={-radius * 2}
              y={-0.22}
              width={radius * 4}
              height={0.44}
              rx={0.22}
              fill="var(--laiton-sur-tole)"
              transform={`rotate(${String(angle)})`}
            />
          ))}
        </motion.g>
      )}

      <motion.g
        key={accent === null ? 'still' : accent.id}
        initial={reaction === null ? false : { scale: accent?.type === 'pawn-out' ? 0.3 : 1 }}
        animate={reaction === null ? { scale: aimed ? 1.14 : 1 } : reaction.animate}
        transition={reaction === null ? SPRING.badge : { duration: reaction.duration, ease: 'easeOut' }}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      >
        {/* Le corps ne tourne pas avec le plateau : le reflet resterait sinon
            en bas à droite pour la moitié des joueurs, et le pion aurait l'air
            éclairé par le sol. */}
        <g transform={`rotate(${String(-boardRotation)})`}>
          {/* Contour d'encre : le cheval se détache de toute case, y compris
              de la sienne (jaune sur jaune : 1,3:1 sans lui). */}
          <circle
            cx={0}
            cy={0}
            r={radius}
            fill={camp.shade}
            stroke={ENCRE_SUR_TOLE}
            strokeWidth={Math.max(0.22, radius * 0.11)}
          />
          <circle cx={0} cy={-radius * 0.07} r={radius * 0.84} fill={camp.color} />
          <Motif camp={camp} radius={radius} />
          <circle
            cx={0}
            cy={-radius * 0.07}
            r={radius * 0.84}
            fill="none"
            stroke="rgb(255 255 255 / 0.28)"
            strokeWidth={0.2}
          />
          <ellipse
            cx={-radius * 0.3}
            cy={-radius * 0.4}
            rx={radius * 0.3}
            ry={radius * 0.2}
            fill="rgb(255 255 255 / 0.62)"
            transform={`rotate(-28 ${String(-radius * 0.3)} ${String(-radius * 0.4)})`}
          />
          {/* Couronne de laiton du cheval rentré : sur un centre encombré, la
              couleur ne suffit plus à dire qui a fini. */}
          {home && (
            <circle
              cx={0}
              cy={0}
              r={radius * 1.18}
              fill="none"
              stroke="var(--laiton-sur-tole)"
              strokeWidth={0.34}
            />
          )}
        </g>
      </motion.g>

      {/*
        Cible de clic généreuse : au doigt, un pion de 2 % de la largeur du
        plateau est une cible trop petite pour être honnête. `2.6` porte le
        cercle à 37 px sur un plateau de téléphone, contre 28 auparavant.
        On s'arrête là : les quatre logements d'une écurie ne sont distants que
        d'une maille et demie, et une cible plus large ferait sortir un autre
        cheval que celui qu'on visait. Le reste du chemin est fait par les
        boutons de coup, en bas de l'écran, qui eux tiennent les 44 px.
      */}
      {interactive && <circle cx={0} cy={0} r={radius * 2.6} fill="transparent" />}
    </motion.g>
  );
}

/**
 * Le motif de casaque : un second repère que la couleur.
 *
 * Vermillon et vert prairie se confondent pour un daltonien protan ou deutan
 * (1,28:1 en niveaux de gris) : la bande, l'étoile, l'écharpe et les pois se
 * distinguent sans voir les couleurs. Dessiné dans l'encre du camp, sur la
 * laque, dans le groupe qui ne tourne pas avec le plateau.
 */
export function Motif({ camp, radius }: { camp: Camp; radius: number }) {
  const ink = camp.ink;
  const cy = -radius * 0.07;
  const r = radius * 0.84;
  const props = { fill: ink, fillOpacity: 0.82 };
  switch (camp.motif) {
    case 'bande':
      return (
        <rect
          data-motif="bande"
          x={-r * 0.92}
          y={cy - r * 0.2}
          width={r * 1.84}
          height={r * 0.4}
          rx={r * 0.12}
          {...props}
        />
      );
    case 'etoile': {
      const points = Array.from({ length: 10 }, (_, index) => {
        const radial = index % 2 === 0 ? r * 0.62 : r * 0.26;
        const angle = (Math.PI * index) / 5 - Math.PI / 2;
        return `${String(Math.cos(angle) * radial)},${String(cy + Math.sin(angle) * radial)}`;
      });
      return <polygon data-motif="etoile" points={points.join(' ')} {...props} />;
    }
    case 'echarpe':
      return (
        <rect
          data-motif="echarpe"
          x={-r * 0.92}
          y={cy - r * 0.18}
          width={r * 1.84}
          height={r * 0.36}
          rx={r * 0.1}
          transform={`rotate(-45 0 ${String(cy)})`}
          {...props}
        />
      );
    case 'pois':
      return (
        <g data-motif="pois" {...props}>
          {[
            [0, -0.42],
            [-0.38, 0.24],
            [0.38, 0.24],
          ].map(([x = 0, y = 0], index) => (
            <circle key={index} cx={x * r} cy={cy + y * r} r={r * 0.19} />
          ))}
        </g>
      );
  }
}
