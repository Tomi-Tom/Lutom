/**
 * Le plateau : le carton incliné sur le plancher, et les chevaux debout dessus.
 *
 * Deux calques, une seule géométrie. Le **plan** est incliné en CSS
 * (perspective, `rotateX`) : il porte le carton peint et éclairé, et les
 * marques au crayon — coups possibles, trajet, rond autour de l'écurie dont
 * c'est le tour. Les **chevaux** sont dans un calque droit, posé au même
 * endroit : chacun est placé par la même projection (`grenier/scene.ts`),
 * debout, plus grand quand il est plus près. Un pion couché avec le carton
 * serait un autocollant.
 *
 * Toutes les coordonnées viennent de `board.ts` du moteur ; la seule liberté
 * prise est la rotation d'ensemble qui amène le joueur local en bas.
 *
 * Le plateau doit respirer : les cases où l'on peut aller sont entourées au
 * crayon, le cheval jouable se soulève, le survol dessine son trajet. Rien de
 * tout cela ne décide quoi que ce soit — la seule source des coups reste
 * `game.legalMoves`.
 */

import { motion } from 'motion/react';
import { useMemo, useState } from 'react';

import {
  CELL,
  centerXY,
  HOME,
  isOnLadder,
  LADDER,
  ladderXY,
  PACE,
  positionXY,
  STABLE,
  stableCenterXY,
  TRACK,
  type GameView,
  type LegalMove,
  type Point,
} from '@lutom/engine';

import { campOf } from '../anim/tokens.js';
import { Carton } from '../grenier/Carton.js';
import { tourner } from '../grenier/peinture.js';
import { projeter } from '../grenier/scene.js';
import { boardRotation, HOME_SCALE, occupancyKey, pawnPoint, PAWN_RADIUS } from '../lib/layout.js';
import type { BeatView } from '../lib/store.js';
import { Pawn, type PawnAccent, type PawnTravel } from './Pawn.js';

export interface BoardProps {
  game: GameView;
  /** Positions **affichées**, en retard sur le serveur : la seule source du dessin. */
  pawns: readonly (readonly number[])[];
  /** Coups jouables ici et maintenant ; vide si ce n'est pas à nous. */
  moves: readonly LegalMove[];
  beat: BeatView | null;
  /** La table nous attend : c'est à nous de jouer. */
  awaiting: boolean;
  onPick: (pawn: number) => void;
  /** Siège dont c'est le tour à l'écran ; `null` si personne (fin, salon). */
  turnSeat?: number | null;
  /**
   * Cheval désigné depuis l'extérieur (survol d'un bouton de coup) : la table
   * le partage avec la barre de choix, pour qu'un bouton allume son pion.
   */
  aim?: number | null;
  onAimChange?: (pawn: number | null) => void;
  /**
   * Au téléphone, le plateau est vu d'au-dessus : à plat, les cases du fond ne
   * rapetissent pas, et chacune gagne trois pixels là où il en manque.
   */
  plat?: boolean;
  /** Couleur posée en bas ; celle du joueur local par défaut. */
  bas?: number;
}

interface Placement {
  seat: number;
  pawn: number;
  quadrant: number;
  position: number;
  point: Point;
}

/** Cercle au crayon, ouvert, qui dépasse un peu son départ : la main qui entoure. */
const ROND = 'M52 4 C80 3 97 22 96 50 C95 80 74 97 47 96 C19 95 3 76 4 49 C5 22 24 6 55 8 C66 9 74 13 80 18';

export function Board({ game, pawns, moves, beat, awaiting, onPick, turnSeat, aim, onAimChange, plat = false, bas }: BoardProps) {
  const [ownAim, setOwnAim] = useState<number | null>(null);
  const aimed = aim === undefined ? ownAim : aim;
  const setAimed = (pawn: number | null): void => {
    setOwnAim(pawn);
    onAimChange?.(pawn);
  };

  const quadrantOf = (seat: number): number => game.quadrants[seat] ?? 0;
  const mySeat = game.seat;
  const myQuadrant = quadrantOf(mySeat);
  const rotation = boardRotation(bas ?? myQuadrant);

  const apart = useMemo(() => apartAt(beat), [beat]);
  const placements = useMemo(
    () => layoutPawns(pawns, (seat) => game.quadrants[seat] ?? 0, apart),
    [pawns, game.quadrants, apart],
  );
  // Les cases tenues par un autre cheval que celui qui bouge : y passer, c'est sauter.
  const occupied = useMemo(() => {
    const keys = new Set<string>();
    for (const placement of placements) {
      if (apart.has(pawnKey(placement.seat, placement.pawn))) continue;
      if (placement.position === STABLE || placement.position === HOME) continue;
      keys.add(occupancyKey(placement.quadrant, placement.position, placement.pawn));
    }
    return keys;
  }, [placements, apart]);

  // La dernière ligne droite : les marches restant devant un cheval en échelle
  // s'éclairent. Le calcul vit ici, avec les positions affichées, pour que
  // l'échelle suive le cheval pas à pas plutôt que l'état du serveur.
  const litSteps = useMemo(
    () => ladderGlow(pawns, (seat) => game.quadrants[seat] ?? 0),
    [pawns, game.quadrants],
  );

  const encore =
    beat !== null && beat.event.type === 'extra-turn'
      ? { id: beat.id, color: campOf(quadrantOf(beat.event.seat)).color }
      : null;

  // Le « Hop ! » de départ ne s'écrit qu'au-dessus de l'écurie concernée.
  const depart =
    beat !== null && beat.event.type === 'pawn-out'
      ? { id: beat.id, quadrant: quadrantOf(beat.event.seat) }
      : null;

  // Le coup désigné : celui que la souris ou le clavier vise. Il n'engage rien,
  // il montre seulement où le cheval irait et ce qu'il écraserait au passage.
  const aimedMove = moves.find((move) => move.pawn === aimed) ?? null;

  const current = turnSeat === undefined ? (game.status === 'playing' ? game.current : null) : turnSeat;
  const turnQuadrant = current === null ? null : quadrantOf(current);

  /** Point du plateau (repère du moteur) vers le calque des chevaux. */
  const versEcran = (p: Point, h = 0) => {
    const r = tourner(p, rotation);
    return plat ? { x: r.x, y: r.y - h * 0.7, s: 1.08 } : projeter(r.x, r.y, h);
  };

  const ordered = sortPawns(placements, beat).map((placement) => ({
    placement,
    screen: versEcran(placement.point),
  }));
  // Les chevaux du fond d'abord : le plus proche passe devant. Celui qui
  // bouge reste au-dessus de tout, on le suit des yeux.
  const moving = movingPawn(beat);
  ordered.sort((a, b) => {
    const am = moving !== null && a.placement.seat === moving.seat && a.placement.pawn === moving.pawn ? 1 : 0;
    const bm = moving !== null && b.placement.seat === moving.seat && b.placement.pawn === moving.pawn ? 1 : 0;
    return am - bm || a.screen.y - b.screen.y;
  });

  return (
    <div className="plateau" role="group" aria-label="Plateau des petits chevaux" data-attente={awaiting ? 'oui' : 'non'} data-plat={plat ? 'oui' : 'non'}>
      <div className="plateau-plan">
        <Carton rotation={rotation} slots={game.pawnsPerPlayer} />
        <svg viewBox="0 0 100 100" className="plateau-marques">
          <g transform={`rotate(${String(rotation)} 50 50)`}>
            {turnQuadrant !== null && <TurnMark key={`tour-${String(current)}`} quadrant={turnQuadrant} />}
            {[0, 1, 2, 3].map((quadrant) => (
              <Ladder key={`ladder-${String(quadrant)}`} quadrant={quadrant} lit={litSteps.get(quadrant) ?? EMPTY_STEPS} />
            ))}
            {game.options.sortieProtegee &&
              game.quadrants.map((quadrant) => <Refuge key={`refuge-${String(quadrant)}`} quadrant={quadrant} />)}

            {/* Trajet en aperçu : des points de graphite, case par case. */}
            {aimedMove !== null && <AimPath key={`aim-${String(aimedMove.pawn)}`} move={aimedMove} quadrant={myQuadrant} />}

            {/* Les chevaux jouables sont entourés au crayon, sur le carton. */}
            {moves.map((move) => (
              <PlayableRing key={`ring-${String(move.pawn)}`} move={move} quadrant={myQuadrant} />
            ))}

            {moves.map((move) => (
              <Destination
                key={`dest-${String(move.pawn)}`}
                move={move}
                quadrant={myQuadrant}
                aimed={aimed === move.pawn}
                onPick={() => onPick(move.pawn)}
                onAim={(value) => setAimed(value ? move.pawn : null)}
              />
            ))}
          </g>
        </svg>
      </div>

      <svg viewBox="0 0 100 100" className="plateau-pions" overflow="visible">
        <defs>
          <radialGradient id="lutom-ombre-pion">
            <stop offset="0%" stopColor="rgb(22 15 8)" stopOpacity="0.72" />
            <stop offset="60%" stopColor="rgb(22 15 8)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="rgb(22 15 8)" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Un 6 qui fait rejouer : « Encore ! » se tamponne au-dessus du centre,
            dans la couleur du camp, le temps du battement (480 ms). C'était une
            ligne de 11 px et rien sur le plateau. */}
        {encore !== null && (
          <Encore key={`encore-${String(encore.id)}`} at={versEcran(centerXY(), CELL * 2.2)} color={encore.color} />
        )}
        {depart !== null && <DepartMark key={`hop-${String(depart.id)}`} at={versEcran(stableCenterXY(depart.quadrant), CELL * 3.4)} />}

        {ordered.map(({ placement, screen }) => {
          const playable = moves.some((move) => placement.seat === mySeat && move.pawn === placement.pawn);
          const radius = (placement.position === HOME ? PAWN_RADIUS * HOME_SCALE : PAWN_RADIUS) * screen.s;
          return (
            <Pawn
              key={`${String(placement.seat)}-${String(placement.pawn)}`}
              camp={campOf(placement.quadrant)}
              point={screen}
              radius={radius}
              boardRotation={0}
              accent={accentFor(beat, placement.seat, placement.pawn, mySeat)}
              travel={travelFor(beat, placement, occupied)}
              // Le numéro du cheval, quand il y a un choix à faire : c'est celui
              // des boutons « Cheval 1 », « Cheval 2 » de la barre.
              number={playable && moves.length > 1 ? placement.pawn + 1 : undefined}
              numberScale={plat ? 1.9 : 1}
              playable={playable}
              aimed={playable && aimed === placement.pawn}
              home={placement.position === HOME}
              button={placement.quadrant === 3 && placement.pawn === 3}
              label={describePawn(placement, placement.seat === mySeat)}
              testId={`pion-${String(placement.seat)}-${String(placement.pawn)}`}
              onPick={playable ? () => onPick(placement.pawn) : undefined}
              onAim={playable ? (value) => setAimed(value ? placement.pawn : null) : undefined}
            />
          );
        })}

        {/* Sur une prise, la croix rouge flotte au-dessus de la victime : posée
            sur le carton, le cheval visé la cacherait. */}
        {moves
          .filter((move) => move.captures !== null)
          .map((move) => {
            const victim = move.captures;
            if (victim === null) return null;
            const where = pawnPoint(quadrantOf(victim.seat), pawns[victim.seat]?.[victim.pawn] ?? STABLE, victim.pawn);
            if (where === null) return null;
            const at = versEcran(where, CELL * 1.75);
            return (
              <CaptureCross
                key={`croix-${String(move.pawn)}`}
                at={at}
                aimed={aimed === move.pawn}
                onPick={() => onPick(move.pawn)}
                onAim={(value) => setAimed(value ? move.pawn : null)}
              />
            );
          })}
      </svg>
    </div>
  );
}

/** Le rond au crayon autour de l'écurie dont c'est le tour : il se trace. */
function TurnMark({ quadrant }: { quadrant: number }) {
  const c = stableCenterXY(quadrant);
  const w = CELL * 6.3;
  return (
    <g transform={`translate(${String(c.x - w / 2)} ${String(c.y - w / 2)}) scale(${String(w / 100)})`} className="tour-crayon">
      <path d={ROND} pathLength={1} />
    </g>
  );
}

/** Une case de sortie protégée (R132) : hachurée au crayon. */
function Refuge({ quadrant }: { quadrant: number }) {
  const p = positionXY(quadrant, 0, 0);
  const t = CELL * 0.86;
  return (
    <rect
      x={p.x - t / 2}
      y={p.y - t / 2}
      width={t}
      height={t}
      fill="none"
      stroke="var(--graphite)"
      strokeWidth={0.5}
      strokeDasharray="1.1 0.9"
    />
  );
}

/**
 * L'échelle d'une couleur : les marches restant devant un cheval engagé
 * prennent la lumière, de plus en plus fort à l'approche du centre.
 */
function Ladder({ quadrant, lit }: { quadrant: number; lit: ReadonlySet<number> }) {
  return (
    <g>
      {Array.from({ length: LADDER }, (_, offset) => {
        const step = offset + 1;
        if (!lit.has(step)) return null;
        const point = ladderXY(quadrant, step);
        const t = CELL * 0.8;
        return (
          <rect
            key={`step-${String(step)}`}
            data-testid="marche-allumee"
            className="marche-allumee"
            x={point.x - t / 2}
            y={point.y - t / 2}
            width={t}
            height={t}
            style={{ animationDelay: `${String(step * 0.08)}s`, opacity: 0.25 + (step / LADDER) * 0.35 }}
          />
        );
      })}
    </g>
  );
}

/** Aucune marche allumée : la même instance pour toutes les échelles au repos. */
const EMPTY_STEPS: ReadonlySet<number> = new Set<number>();

/**
 * Les marches allumées de chaque couleur, quadrant par quadrant.
 *
 * On n'allume que les marches **devant** le cheval : celle où il est posé
 * resterait comptée dans « ce qu'il lui reste », et le joueur lirait un pas de
 * trop. Deux chevaux d'une même couleur partagent l'allumage — une marche est
 * allumée ou elle ne l'est pas, elle ne l'est pas deux fois.
 */
function ladderGlow(
  pawns: readonly (readonly number[])[],
  quadrantOf: (seat: number) => number,
): Map<number, Set<number>> {
  const lit = new Map<number, Set<number>>();
  pawns.forEach((row, seat) => {
    const quadrant = quadrantOf(seat);
    for (const position of row) {
      if (!isOnLadder(position)) continue;
      const steps = lit.get(quadrant) ?? new Set<number>();
      for (let step = position - TRACK + 2; step <= LADDER; step += 1) steps.add(step);
      lit.set(quadrant, steps);
    }
  });
  return lit;
}

/** « Hop ! » au crayon au-dessus de l'écurie d'où un cheval sort. */
function DepartMark({ at }: { at: Point }) {
  return (
    <g data-testid="cloche-depart" className="depart-hop" transform={`translate(${String(at.x)} ${String(at.y)})`}>
      <text textAnchor="middle">Hop !</text>
    </g>
  );
}

/** Le cheval jouable, entouré au crayon sur le carton. */
function PlayableRing({ move, quadrant }: { move: LegalMove; quadrant: number }) {
  const p = positionXY(quadrant, move.from, move.pawn);
  const r = CELL * 0.52;
  return <circle className="anneau-jouable" cx={p.x} cy={p.y} r={r} />;
}

/** Case d'arrivée d'un coup offert : entourée au crayon, elle se clique. */
function Destination({
  move,
  quadrant,
  aimed,
  onPick,
  onAim,
}: {
  move: LegalMove;
  quadrant: number;
  aimed: boolean;
  onPick: () => void;
  onAim: (aimed: boolean) => void;
}) {
  const camp = campOf(quadrant);
  const point = positionXY(quadrant, move.to, move.pawn);
  const eats = move.captures !== null;
  const home = move.to === HOME;
  // Sur une prise, le rond est plus large que le cheval visé : il dépasse.
  const w = CELL * (eats ? 1.34 : 1.02) * (aimed ? 1.08 : 1);

  return (
    <g
      className={`destination${eats ? ' destination-prise' : ''}${aimed ? ' destination-visee' : ''}`}
      role="button"
      aria-label={`Jouer le cheval ${String(move.pawn + 1)}${eats ? ' et prendre' : ''}`}
      onClick={onPick}
      onPointerEnter={() => onAim(true)}
      onPointerLeave={() => onAim(false)}
    >
      <circle cx={point.x} cy={point.y} r={CELL * 0.44} fill={camp.color} fillOpacity={0.3} className="destination-nappe" />
      <g transform={`translate(${String(point.x - w / 2)} ${String(point.y - w / 2)}) scale(${String(w / 100)})`}>
        {home ? <path d={ETOILE} className="destination-trait" /> : <path d={ROND} className="destination-trait" />}
      </g>
      <circle cx={point.x} cy={point.y} r={CELL * 0.62} fill="transparent" />
    </g>
  );
}

const ETOILE = 'M50 8 L61 38 L93 39 L67 58 L77 90 L50 71 L23 90 L33 58 L7 39 L39 38Z';

/** La croix rouge d'une prise possible, au-dessus de la tête de la victime. */
function CaptureCross({
  at,
  aimed,
  onPick,
  onAim,
}: {
  at: Point;
  aimed: boolean;
  onPick: () => void;
  onAim: (aimed: boolean) => void;
}) {
  const s = CELL * (aimed ? 0.56 : 0.46);
  return (
    <g
      className="croix-prise"
      transform={`translate(${String(at.x)} ${String(at.y)})`}
      onClick={onPick}
      onPointerEnter={() => onAim(true)}
      onPointerLeave={() => onAim(false)}
    >
      <circle r={s * 0.95} className="croix-prise-fond" />
      <path d={`M${String(-s / 2)} ${String(-s / 2)} L${String(s / 2)} ${String(s / 2)} M${String(s / 2)} ${String(-s / 2)} L${String(-s / 2)} ${String(s / 2)}`} />
    </g>
  );
}

/** Le trajet exact du coup visé, tel que le serveur l'a calculé (D12) : des points de graphite. */
function AimPath({ move, quadrant }: { move: LegalMove; quadrant: number }) {
  const points = move.path
    .slice(0, -1)
    .filter((position) => position !== STABLE)
    .map((position) => positionXY(quadrant, position, move.pawn));

  return (
    <g className="trajet">
      {points.map((point, index) => (
        <motion.circle
          key={`dot-${String(index)}`}
          cx={point.x}
          cy={point.y}
          r={CELL * 0.11}
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.8 }}
          transition={{ delay: 0.03 * index, duration: 0.12 }}
        />
      ))}
    </g>
  );
}

/** Le tampon du 6 qui fait rejouer. */
function Encore({ at, color }: { at: Point; color: string }) {
  return (
    <motion.g
      data-testid="encore"
      pointerEvents="none"
      initial={{ scale: 1.8, opacity: 0, rotate: -8 }}
      animate={{ scale: [1.8, 0.94, 1, 1], opacity: [0, 1, 1, 0], rotate: [-8, 2, -3, -3] }}
      transition={{ duration: 0.46, times: [0, 0.3, 0.75, 1], ease: 'easeOut' }}
      style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
    >
      <text
        x={at.x}
        y={at.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={7}
        fill={color}
        stroke="#2b2620"
        strokeWidth={0.35}
        paintOrder="stroke"
        style={{ fontFamily: 'var(--font-titre)' }}
      >
        Encore !
      </text>
    </motion.g>
  );
}

/** Le cheval que le battement en cours déplace, s'il y en a un. */
function movingPawn(beat: BeatView | null): { seat: number; pawn: number } | null {
  const event = beat?.event ?? null;
  if (event === null || !('pawn' in event)) return null;
  return { seat: event.seat, pawn: event.pawn };
}

/**
 * Place tous les chevaux, en écartant ceux qui partagent un point.
 *
 * Le barrage (R119) et surtout le centre réunissent plusieurs chevaux au même
 * endroit : sans écartement, on croirait en avoir perdu.
 */
function layoutPawns(
  pawns: readonly (readonly number[])[],
  quadrantOf: (seat: number) => number,
  apart: ReadonlySet<string> = NOBODY,
): Placement[] {
  const entries = pawns.flatMap((row, seat) =>
    row.map((position, pawn) => ({ seat, pawn, position, quadrant: quadrantOf(seat) })),
  );

  // Un cheval « à part » ne compte pas dans l'occupation : il traverse la
  // case (il saute par-dessus) ou il vient d'y être mangé. Il se pose au
  // centre, et les autres ne s'écartent pas pour lui.
  const placed: Placement[] = [];
  const counted = entries.filter((entry) => {
    if (!apart.has(pawnKey(entry.seat, entry.pawn))) return true;
    const point = pawnPoint(entry.quadrant, entry.position, entry.pawn);
    if (point !== null) placed.push({ ...entry, point });
    return false;
  });

  const totals = new Map<string, number>();
  for (const entry of counted) {
    const key = occupancyKey(entry.quadrant, entry.position, entry.pawn);
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }

  const ranks = new Map<string, number>();
  for (const entry of counted) {
    const key = occupancyKey(entry.quadrant, entry.position, entry.pawn);
    const rank = ranks.get(key) ?? 0;
    ranks.set(key, rank + 1);
    const point = pawnPoint(entry.quadrant, entry.position, entry.pawn, rank, totals.get(key) ?? 1);
    if (point !== null) placed.push({ ...entry, point });
  }
  return placed;
}

const NOBODY: ReadonlySet<string> = new Set<string>();

function pawnKey(seat: number, pawn: number): string {
  return `${String(seat)}-${String(pawn)}`;
}

/**
 * Les chevaux qui ne doivent pas pousser les autres à ce battement.
 *
 * - Le marcheur, sur une case de passage : il saute par-dessus l'occupant,
 *   qui ne bouge pas (il s'écartait de 9 px puis revenait à chaque passage).
 * - La victime d'une prise, dès l'arrivée du mangeur (battement `impact`) :
 *   il se pose au centre de la case, pas décalé de 16 px au-dessus d'elle.
 */
function apartAt(beat: BeatView | null): Set<string> {
  const apart = new Set<string>();
  if (beat === null) return apart;
  const event = beat.event;
  if (event.type === 'pawn-moved' && beat.step !== undefined && beat.step.index < beat.step.count - 1) {
    apart.add(pawnKey(event.seat, event.pawn));
  }
  if (beat.impact !== undefined) {
    apart.add(pawnKey(beat.impact.seat, beat.impact.pawn));
    if (event.type === 'pawn-moved') apart.add(pawnKey(event.seat, event.pawn));
  }
  return apart;
}

/** Le geste d'un cheval à ce battement : un pas, ou un saut par-dessus un cheval. */
function travelFor(beat: BeatView | null, placement: Placement, occupied: ReadonlySet<string>): PawnTravel | null {
  if (beat === null) return null;
  const event = beat.event;
  if (event.type !== 'pawn-moved' || event.seat !== placement.seat || event.pawn !== placement.pawn) return null;
  const key = occupancyKey(placement.quadrant, placement.position, placement.pawn);
  const over = beat.step !== undefined && beat.step.index < beat.step.count - 1 && occupied.has(key);
  return { kind: over ? 'saut' : 'pas', ms: Math.max(60, Math.round(Math.min(beat.hold, PACE.step) * 0.92)) };
}

/** Le cheval qui bouge passe devant les autres : on le suit des yeux. */
function sortPawns(placements: readonly Placement[], beat: BeatView | null): Placement[] {
  const event = beat?.event ?? null;
  if (event === null || !('pawn' in event)) return [...placements];
  return [...placements].sort((left, right) => {
    const rank = (item: Placement) => (item.seat === event.seat && item.pawn === event.pawn ? 1 : 0);
    return rank(left) - rank(right);
  });
}

function accentFor(beat: BeatView | null, seat: number, pawn: number, mySeat = -1): PawnAccent | null {
  if (beat === null) return null;
  if (beat.impact !== undefined && beat.impact.seat === seat && beat.impact.pawn === pawn) {
    return { id: beat.id, type: 'pawn-impact' };
  }
  const event = beat.event;
  switch (event.type) {
    case 'pawn-out':
    case 'pawn-moved':
    case 'pawn-bounced':
    case 'pawn-captured':
    case 'pawn-home':
      if (event.seat !== seat || event.pawn !== pawn) return null;
      // Une prise entre deux autres joueurs se joue plus court : quand les
      // robots enchaînent, on n'attend pas le gag en entier.
      if (event.type === 'pawn-captured' && event.seat !== mySeat && event.by !== mySeat) {
        return { id: beat.id, type: event.type, quick: true };
      }
      return { id: beat.id, type: event.type };
    default:
      return null;
  }
}

function describePawn(placement: Placement, mine: boolean): string {
  const camp = campOf(placement.quadrant);
  const owner = mine ? 'Votre cheval' : `Cheval ${camp.label.toLowerCase()}`;
  return `${owner} ${String(placement.pawn + 1)} — ${describePosition(placement.position)}`;
}

function describePosition(position: number): string {
  if (position === STABLE) return 'à l’écurie';
  if (position === HOME) return 'arrivé au centre';
  if (isOnLadder(position)) return `marche ${String(position - TRACK + 1)} de l’échelle`;
  return `case ${String(position + 1)} du parcours`;
}
