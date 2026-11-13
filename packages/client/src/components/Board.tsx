/**
 * Le plateau : un seul SVG, une seule rotation.
 *
 * Toutes les coordonnées viennent de `board.ts` du moteur, testé de son côté ;
 * ce fichier ne fait que les peindre. La seule liberté prise est la rotation
 * d'ensemble qui amène le joueur local en bas — un `rotate` sur un groupe, pas
 * un recalcul de cases, parce qu'un plateau qui se recalcule finit par ne plus
 * coïncider avec le moteur au bout de la troisième variante.
 *
 * Le plateau doit respirer : les cases où l'on peut aller s'allument, le cheval
 * jouable pulse, le survol dessine son trajet. Rien de tout cela ne décide quoi
 * que ce soit — la seule source des coups reste `game.legalMoves`.
 */

import { motion } from 'motion/react';
import { useMemo, useState } from 'react';

import {
  caseXY,
  CELL,
  centerXY,
  exitCell,
  HOME,
  isOnLadder,
  LADDER,
  ladderXY,
  PACE,
  positionXY,
  QUARTER,
  STABLE,
  STABLE_SLOTS,
  stableXY,
  TRACK,
  type GameView,
  type LegalMove,
  type Point,
} from '@lutom/engine';

import {
  campOf,
  CLOCHE_BALANCEMENT_MS,
  CLOCHE_BARRIERE_MS,
  CLOCHE_ENTREE_MS,
  DANGER_SUR_TOLE,
  ENCRE_SUR_TOLE,
  SPRING,
  TEINTE_CASE,
  TRAIT_NEUTRE,
  type Camp,
} from '../anim/tokens.js';
import {
  boardRotation,
  HOME_SCALE,
  occupancyKey,
  pawnPoint,
  PAWN_RADIUS,
  stablePen,
  type Rect,
} from '../lib/layout.js';
import type { BeatView } from '../lib/store.js';
import { Pawn, type PawnAccent, type PawnTravel } from './Pawn.js';

export interface BoardProps {
  game: GameView;
  /** Positions **affichées**, en retard sur le serveur : la seule source du dessin. */
  pawns: readonly (readonly number[])[];
  /** Coups jouables ici et maintenant ; vide si ce n'est pas à nous. */
  moves: readonly LegalMove[];
  beat: BeatView | null;
  /** La table nous attend : le plateau entier prend la couleur du camp local. */
  awaiting: boolean;
  onPick: (pawn: number) => void;
  /**
   * Cheval désigné depuis l'extérieur (survol d'un bouton de coup) : la table
   * le partage avec la barre de choix, pour qu'un bouton allume son pion.
   */
  aim?: number | null;
  onAimChange?: (pawn: number | null) => void;
}

interface Placement {
  seat: number;
  pawn: number;
  quadrant: number;
  position: number;
  point: Point;
}

/** Côté d'une case dessinée : un peu moins que la maille, pour voir le joint. */
const TILE = CELL * 0.84;

export function Board({ game, pawns, moves, beat, awaiting, onPick, aim, onAimChange }: BoardProps) {
  const [ownAim, setOwnAim] = useState<number | null>(null);
  const aimed = aim === undefined ? ownAim : aim;
  const setAimed = (pawn: number | null): void => {
    setOwnAim(pawn);
    onAimChange?.(pawn);
  };

  const quadrantOf = (seat: number): number => game.quadrants[seat] ?? 0;
  const mySeat = game.seat;
  const myQuadrant = quadrantOf(mySeat);
  const rotation = boardRotation(myQuadrant);

  const seats = useMemo(
    () => Array.from({ length: game.playerCount }, (_, seat) => seat),
    [game.playerCount],
  );
  const quadrantsInPlay = seats.map(quadrantOf);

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
  // Le haut de l'écran, exprimé dans le repère du plateau : un cheval mangé
  // s'envole vers le haut pour tout le monde, quelle que soit la rotation.
  const up = useMemo(() => {
    const radians = (rotation * Math.PI) / 180;
    return { x: -Math.sin(radians), y: -Math.cos(radians) };
  }, [rotation]);

  // La dernière ligne droite : les marches restant devant un cheval en échelle
  // s'allument. Le calcul vit ici, avec les positions affichées, pour que
  // l'échelle suive le cheval pas à pas plutôt que l'état du serveur.
  const litSteps = useMemo(
    () => ladderGlow(pawns, (seat) => game.quadrants[seat] ?? 0),
    [pawns, game.quadrants],
  );

  const celebration =
    beat !== null && beat.event.type === 'game-end'
      ? { id: beat.id, color: campOf(quadrantOf(beat.event.winner)).color }
      : null;

  // Un 6 qui fait rejouer : « Encore ! » se tamponne au centre, dans la
  // couleur du camp, le temps du battement (480 ms). C'était une pastille de
  // 12 px sur le siège d'en face et une ligne de 11 px.
  const encore =
    beat !== null && beat.event.type === 'extra-turn'
      ? { id: beat.id, camp: campOf(quadrantOf(beat.event.seat)) }
      : null;

  // La cloche ne sonne qu'au-dessus de l'écurie concernée : on retient le
  // quadrant du cheval qui sort, pas le fait qu'un cheval soit sorti. Quatre
  // cloches qui sonnent ensemble ne diraient plus qui part.
  const bell =
    beat !== null && beat.event.type === 'pawn-out'
      ? { id: beat.id, quadrant: quadrantOf(beat.event.seat) }
      : null;

  // Le coup désigné : celui que la souris ou le clavier vise. Il n'engage rien,
  // il montre seulement où le cheval irait et ce qu'il écraserait au passage.
  const aimedMove = moves.find((move) => move.pawn === aimed) ?? null;
  const captured = aimedMove?.captures ?? null;
  const capturedPoint =
    captured === null
      ? null
      : pawnPoint(
          quadrantOf(captured.seat),
          pawns[captured.seat]?.[captured.pawn] ?? STABLE,
          captured.pawn,
        );

  return (
    <svg
      viewBox="-7 -7 114 114"
      className="h-full w-full"
      role="img"
      aria-label="Plateau des petits chevaux"
    >
      <defs>
        <linearGradient id="lutom-frame" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2e7a58" />
          <stop offset="42%" stopColor="#144f3d" />
          <stop offset="100%" stopColor="#07201a" />
        </linearGradient>
        <radialGradient id="lutom-plate" cx="0.3" cy="0.12" r="1">
          <stop offset="0%" stopColor="#fdf8ec" />
          <stop offset="52%" stopColor="#f2e7cf" />
          <stop offset="100%" stopColor="#ddc9a0" />
        </radialGradient>
        <radialGradient id="lutom-center" cx="0.34" cy="0.28" r="0.85">
          <stop offset="0%" stopColor="#f7dc9c" />
          <stop offset="70%" stopColor="#e8b23a" />
          <stop offset="100%" stopColor="#6e4f0f" />
        </radialGradient>
      </defs>

      {/* Le cadre est l'émail vert de la piste, le fond la tôle crème
          lithographiée, le centre la cloche de laiton. Ils ne tournent pas : leur lumière vient d'en haut,
          la faire pivoter avec le plateau donnerait un objet éclairé par le bas. */}
      <rect x={-7} y={-7} width={114} height={114} rx={7} fill="url(#lutom-frame)" />
      <rect
        x={-7}
        y={-7}
        width={114}
        height={114}
        rx={7}
        fill="none"
        stroke="rgb(0 0 0 / 0.45)"
        strokeWidth={0.7}
      />
      <rect x={-2.6} y={-2.6} width={105.2} height={105.2} rx={4} fill="url(#lutom-plate)" />
      <rect
        x={-2.6}
        y={-2.6}
        width={105.2}
        height={105.2}
        rx={4}
        fill="none"
        stroke="rgb(16 24 31 / 0.22)"
        strokeWidth={0.5}
      />

      {/* Quand la table nous attend, c'est le plateau entier qui respire dans
          notre couleur : on sait que c'est à soi sans lire une seule ligne. */}
      {awaiting && (
        <motion.rect
          x={-4.6}
          y={-4.6}
          width={109.2}
          height={109.2}
          rx={5.5}
          fill="none"
          stroke={campOf(myQuadrant).color}
          strokeWidth={2.4}
          animate={{ opacity: [0.3, 0.95, 0.3] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}

      {/* La victoire se fête sur le plateau avant le tableau final : la table
          se soulève d'un rien vers le centre, où vient d'entrer le gagnant. */}
      <motion.g
        key={celebration === null ? 'calme' : `fete-${String(celebration.id)}`}
        initial={false}
        animate={celebration === null ? { scale: 1 } : { scale: [1, 1.045, 1.03] }}
        transition={celebration === null ? { duration: 0.2 } : { duration: 0.7, ease: [0.2, 0.8, 0.3, 1] }}
        style={{ transformBox: 'view-box', transformOrigin: '50% 50%' }}
      >
      <g transform={`rotate(${String(rotation)} 50 50)`}>
        <TrackCells options={game.options} quadrantsInPlay={quadrantsInPlay} />
        {quadrantsInPlay.map((quadrant) => (
          <Ladder
            key={`ladder-${String(quadrant)}`}
            quadrant={quadrant}
            lit={litSteps.get(quadrant) ?? EMPTY_STEPS}
          />
        ))}
        <Center quadrantsInPlay={quadrantsInPlay} />
        {quadrantsInPlay.map((quadrant) => (
          <Stable
            key={`stable-${String(quadrant)}`}
            quadrant={quadrant}
            rotation={rotation}
            up={up}
            slots={game.pawnsPerPlayer}
            ringing={bell !== null && bell.quadrant === quadrant ? bell.id : null}
          />
        ))}

        {/* Trajet en aperçu : il se dessine tout seul de la case de départ à
            l'arrivée, ce qui rend lisible d'un coup d'oeil un chemin qui passe
            un coin ou bifurque dans l'échelle. */}
        {aimedMove !== null && (
          <AimPath key={`aim-${String(aimedMove.pawn)}`} move={aimedMove} quadrant={myQuadrant} />
        )}

        {capturedPoint !== null && (
          <motion.g
            key={`capture-${String(captured?.seat ?? 0)}-${String(captured?.pawn ?? 0)}`}
            animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.12, 0.9] }}
            transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          >
            <circle
              cx={capturedPoint.x}
              cy={capturedPoint.y}
              r={PAWN_RADIUS * 1.9}
              fill="none"
              stroke={DANGER_SUR_TOLE}
              strokeWidth={0.6}
              strokeDasharray="1.6 1.2"
            />
          </motion.g>
        )}

        {/* Les destinations offertes s'allument. C'est la seule chose qui dit
            au joueur que la partie attend un geste de lui. */}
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

        {sortPawns(placements, beat).map((placement) => {
          const playable = moves.some(
            (move) => placement.seat === mySeat && move.pawn === placement.pawn,
          );
          return (
            <Pawn
              key={`${String(placement.seat)}-${String(placement.pawn)}`}
              camp={campOf(placement.quadrant)}
              point={placement.point}
              // Un cheval rentré ne joue plus : il se range, plus petit, dans
              // le quartier de sa couleur, où quatre camps doivent tenir.
              radius={placement.position === HOME ? PAWN_RADIUS * HOME_SCALE : PAWN_RADIUS}
              boardRotation={rotation}
              accent={accentFor(beat, placement.seat, placement.pawn)}
              travel={travelFor(beat, placement, occupied)}
              up={up}
              playable={playable}
              aimed={playable && aimed === placement.pawn}
              // Le numéro du cheval, quand il y a un choix à faire : c'est celui
              // des boutons « Cheval 1 », « Cheval 2 » de la barre.
              number={playable && moves.length > 1 ? placement.pawn + 1 : undefined}
              home={placement.position === HOME}
              label={describePawn(placement, placement.seat === mySeat)}
              testId={`pion-${String(placement.seat)}-${String(placement.pawn)}`}
              onPick={playable ? () => onPick(placement.pawn) : undefined}
              onAim={playable ? (value) => setAimed(value ? placement.pawn : null) : undefined}
            />
          );
        })}
      </g>
      {celebration !== null && <Victory key={celebration.id} color={celebration.color} />}
      {encore !== null && <Encore key={encore.id} camp={encore.camp} />}
      </motion.g>
    </svg>
  );
}

/** Le tampon du 6 qui fait rejouer, posé sur l'étoile du centre. */
function Encore({ camp }: { camp: Camp }) {
  const center = centerXY();
  return (
    <motion.g
      data-testid="encore"
      pointerEvents="none"
      initial={{ scale: 1.8, opacity: 0, rotate: -8 }}
      animate={{ scale: [1.8, 0.94, 1, 1], opacity: [0, 1, 1, 0], rotate: [-8, 2, 0, 0] }}
      transition={{ duration: 0.46, times: [0, 0.3, 0.75, 1], ease: 'easeOut' }}
      style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
    >
      <rect
        x={center.x - CELL * 1.7}
        y={center.y - CELL * 0.55}
        width={CELL * 3.4}
        height={CELL * 1.1}
        rx={CELL * 0.3}
        fill={camp.color}
        stroke={ENCRE_SUR_TOLE}
        strokeWidth={0.5}
      />
      <text
        x={center.x}
        y={center.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={CELL * 0.62}
        fontWeight={800}
        fill={camp.ink}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        Encore !
      </text>
    </motion.g>
  );
}

/** Les rayons de la victoire, qui partent du centre en couleur du gagnant. */
function Victory({ color }: { color: string }) {
  const center = centerXY();
  return (
    <g data-testid="victoire" pointerEvents="none">
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index * 30 * Math.PI) / 180;
        return (
          <motion.line
            key={index}
            x1={center.x + Math.cos(angle) * CELL * 0.9}
            y1={center.y + Math.sin(angle) * CELL * 0.9}
            x2={center.x + Math.cos(angle) * CELL * 2.2}
            y2={center.y + Math.sin(angle) * CELL * 2.2}
            stroke={index % 2 === 0 ? color : 'var(--paper-hi)'}
            strokeWidth={0.9}
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: [0, 1, 1], opacity: [0, 1, 0] }}
            transition={{ duration: 1.2, delay: 0.04 * index, ease: 'easeOut' }}
          />
        );
      })}
    </g>
  );
}

/** Les 56 cases du circuit, teintées par quart de couleur. */
function TrackCells({
  options,
  quadrantsInPlay,
}: {
  options: GameView['options'];
  quadrantsInPlay: readonly number[];
}) {
  const exits = new Map(quadrantsInPlay.map((quadrant) => [exitCell(quadrant), quadrant]));
  return (
    <g>
      {Array.from({ length: TRACK }, (_, index) => {
        const point = caseXY(index);
        const owner = Math.floor(index / QUARTER);
        const inPlay = quadrantsInPlay.includes(owner);
        const camp = campOf(owner);
        const exitOf = exits.get(index);
        return (
          <g key={`case-${String(index)}`}>
            <rect
              x={point.x - TILE / 2}
              y={point.y - TILE / 2}
              width={TILE}
              height={TILE}
              rx={CELL * 0.22}
              // Teinte à 32 % et trait de la couleur « sur tôle » : la case se
              // lisait surtout par son joint (1,06 à 1,24:1 sur la tôle).
              fill={inPlay ? camp.color : '#cdc2a6'}
              fillOpacity={inPlay ? TEINTE_CASE : 0.2}
              stroke={inPlay ? camp.onTole : TRAIT_NEUTRE}
              strokeOpacity={inPlay ? 0.9 : 0.75}
              strokeWidth={0.36}
            />
            {exitOf !== undefined && <ExitMark point={point} quadrant={exitOf} options={options} />}
          </g>
        );
      })}
    </g>
  );
}

/** Case de sortie : c'est de là que jaillissent les chevaux d'une couleur. */
function ExitMark({
  point,
  quadrant,
  options,
}: {
  point: Point;
  quadrant: number;
  options: GameView['options'];
}) {
  const camp = campOf(quadrant);
  return (
    <g>
      <rect
        x={point.x - TILE / 2}
        y={point.y - TILE / 2}
        width={TILE}
        height={TILE}
        rx={CELL * 0.22}
        // En contour épais, plus en aplat à 72 % : un cheval posé sur sa case
        // de sortie ne se lisait que par son ombre.
        fill={camp.color}
        fillOpacity={0.45}
        stroke={camp.onTole}
        strokeWidth={0.75}
      />
      <circle cx={point.x} cy={point.y} r={TILE * 0.16} fill={camp.onTole} fillOpacity={0.9} />
      {/* Le refuge (R132) change la façon de jouer : il doit se voir sur la case,
          pas seulement dans la liste des variantes du salon. */}
      {options.sortieProtegee && (
        <rect
          x={point.x - TILE / 2}
          y={point.y - TILE / 2}
          width={TILE}
          height={TILE}
          rx={CELL * 0.22}
          fill="none"
          stroke="var(--laiton-sur-tole)"
          strokeWidth={0.55}
          strokeDasharray="1.1 0.9"
        />
      )}
    </g>
  );
}

/**
 * L'échelle d'une couleur : six marches privées, de plus en plus lumineuses.
 *
 * Les marches restant devant un cheval engagé s'allument de laiton, de plus en
 * plus fort à l'approche du centre : c'est la dernière ligne droite, et la
 * seule chose du plateau qui dise, sans chiffre, ce qu'il reste à faire.
 */
function Ladder({ quadrant, lit }: { quadrant: number; lit: ReadonlySet<number> }) {
  const camp = campOf(quadrant);
  return (
    <g>
      {Array.from({ length: LADDER }, (_, offset) => {
        const step = offset + 1;
        const point = ladderXY(quadrant, step);
        return (
          <g key={`step-${String(step)}`}>
            <rect
              x={point.x - TILE / 2}
              y={point.y - TILE / 2}
              width={TILE}
              height={TILE}
              rx={CELL * 0.22}
              fill={camp.color}
              fillOpacity={0.3 + (step / LADDER) * 0.5}
              stroke={camp.onTole}
              strokeOpacity={0.9}
              strokeWidth={0.36}
            />
            {lit.has(step) && (
              <motion.rect
                data-testid="marche-allumee"
                x={point.x - TILE / 2}
                y={point.y - TILE / 2}
                width={TILE}
                height={TILE}
                rx={CELL * 0.22}
                fill="var(--laiton-sur-tole)"
                stroke="var(--laiton-sur-tole)"
                strokeWidth={0.5}
                // Le halo monte avec la marche : la dernière, celle qui touche
                // le centre, est la plus chaude des six.
                animate={{ fillOpacity: [0.1, 0.16 + (step / LADDER) * 0.3, 0.1] }}
                transition={{
                  duration: 1.6,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  // Les marches s'allument l'une après l'autre, du cheval vers
                  // l'arrivée : l'échelle indique un sens, pas une zone.
                  delay: step * 0.08,
                }}
              />
            )}
          </g>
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

/** L'arrivée : quatre quartiers qui pointent vers les quatre échelles. */
function Center({ quadrantsInPlay }: { quadrantsInPlay: readonly number[] }) {
  const center = centerXY();
  // Un peu plus large que la case centrale, pour loger les chevaux rentrés,
  // mais assez court pour ne pas recouvrir la sixième marche des échelles.
  const half = CELL * 0.72;
  // Les quartiers suivent les côtés naturels du plateau : haut, droite, bas,
  // gauche — c'est l'ordre dans lequel les échelles débouchent (voir layout.ts).
  const wedges: readonly Point[][] = [
    [
      { x: -half, y: -half },
      { x: half, y: -half },
    ],
    [
      { x: half, y: -half },
      { x: half, y: half },
    ],
    [
      { x: half, y: half },
      { x: -half, y: half },
    ],
    [
      { x: -half, y: half },
      { x: -half, y: -half },
    ],
  ];

  return (
    <g>
      <circle cx={center.x} cy={center.y} r={half * 2.2} fill="url(#lutom-center)" opacity={0.2} />
      {wedges.map((corners, quadrant) => {
        const camp = campOf(quadrant);
        const points = corners
          .map((corner) => `${String(center.x + corner.x)},${String(center.y + corner.y)}`)
          .join(' ');
        return (
          <polygon
            key={`wedge-${String(quadrant)}`}
            points={`${String(center.x)},${String(center.y)} ${points}`}
            fill={camp.color}
            fillOpacity={quadrantsInPlay.includes(quadrant) ? 0.85 : 0.22}
            stroke="rgb(16 24 31 / 0.3)"
            strokeWidth={0.3}
          />
        );
      })}
      <rect
        x={center.x - half}
        y={center.y - half}
        width={half * 2}
        height={half * 2}
        rx={CELL * 0.16}
        fill="none"
        stroke="var(--laiton-sur-tole)"
        strokeWidth={0.7}
      />
      {/* L'étoile de l'arrivée : le seul point du plateau où toutes les
          couleurs finissent, il mérite une marque à lui. */}
      <path
        d={starPath(center, CELL * 0.3, CELL * 0.13)}
        fill="var(--laiton-sur-tole)"
        fillOpacity={0.95}
      />
    </g>
  );
}

/** L'écurie : un enclos de feutrine et ses quatre logements creusés. */
function Stable({
  quadrant,
  rotation,
  up,
  slots,
  ringing,
}: {
  quadrant: number;
  rotation: number;
  /** Le haut de l'écran dans le repère du plateau. */
  up: Point;
  /** Chevaux par joueur : deux en formule courte, pas de logement vide trompeur. */
  slots: number;
  /** Identifiant du battement qui fait sonner la cloche ici, `null` sinon. */
  ringing: number | null;
}) {
  const camp = campOf(quadrant);
  const pen = stablePen(quadrant);
  const middle = { x: pen.x + pen.width / 2, y: pen.y + pen.height / 2 };
  const label = {
    x: middle.x - up.x * (pen.height / 2 + CELL * 0.5),
    y: middle.y - up.y * (pen.height / 2 + CELL * 0.5),
  };
  const bellAt = {
    x: middle.x + up.x * (pen.height / 2 + CELL * 0.46),
    y: middle.y + up.y * (pen.height / 2 + CELL * 0.46),
  };
  return (
    <g>
      <rect
        x={pen.x}
        y={pen.y}
        width={pen.width}
        height={pen.height}
        rx={CELL * 0.45}
        fill={camp.shade}
        fillOpacity={0.28}
        stroke={camp.onTole}
        strokeWidth={0.55}
      />
      {Array.from({ length: Math.min(slots, STABLE_SLOTS) }, (_, slot) => {
        const point = stableXY(quadrant, slot);
        return (
          <circle
            key={`slot-${String(slot)}`}
            cx={point.x}
            cy={point.y}
            r={PAWN_RADIUS * 1.12}
            fill="rgb(16 24 31 / 0.22)"
            stroke="rgb(16 24 31 / 0.16)"
            strokeWidth={0.3}
          />
        );
      })}
      {/* L'étiquette de l'enclos se relit droite quel que soit le camp regardé :
          la rotation du plateau est annulée juste pour elle. */}
      {/* Sous l'enclos **à l'écran**, et la cloche au-dessus : posées dans le
          repère du plateau, elles se retrouvaient l'une sur l'autre pour les
          camps tournés (« BL🔔ROI »). */}
      <text
        x={label.x}
        y={label.y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={2.6}
        fontWeight={700}
        fill={camp.onTole}
        transform={`rotate(${String(-rotation)} ${String(label.x)} ${String(label.y)})`}
      >
        {camp.label.toUpperCase()}
      </text>

      {ringing !== null && (
        <StartBell key={`cloche-${String(ringing)}`} pen={pen} at={bellAt} camp={camp} rotation={rotation} />
      )}
    </g>
  );
}

/**
 * La cloche de départ, et la barrière du box qui s'ouvre sous elle.
 *
 * La sortie d'écurie est le seul moment où un cheval apparaît sur la piste :
 * sans marque au-dessus de l'enclos, on le découvre déjà parti. La cloche se
 * monte comme le pion — un groupe qui entre, un groupe qui oscille — pour que
 * le balancement tourne autour de l'anse et non autour d'une boîte qui bouge.
 * Elle se relit droite quel que soit le camp regardé : la rotation du plateau
 * lui est retirée, comme à l'étiquette de l'enclos.
 */
function StartBell({
  pen,
  at,
  camp,
  rotation,
}: {
  pen: Rect;
  /** Au-dessus de l'enclos, à l'écran. */
  at: Point;
  camp: Camp;
  rotation: number;
}) {
  const x = at.x;
  const y = at.y;
  const size = CELL * 0.34;

  return (
    <g>
      {/* La barrière bascule vers l'avant : le box s'ouvre, il ne s'efface pas. */}
      <motion.rect
        x={pen.x + pen.width * 0.2}
        y={pen.y - 0.22}
        width={pen.width * 0.6}
        height={0.44}
        rx={0.22}
        fill={camp.shade}
        stroke="var(--laiton-sur-tole)"
        strokeWidth={0.18}
        initial={{ rotateX: 0, opacity: 0.9 }}
        animate={{ rotateX: -78, opacity: 0.35 }}
        transition={{ duration: CLOCHE_BARRIERE_MS / 1000, ease: 'easeOut' }}
        style={{ transformBox: 'fill-box', transformOrigin: 'top' }}
      />

      {/* La rotation du plateau est retirée sur un groupe à part : posée sur le
          groupe animé, l'attribut `transform` serait écrasé par le `transform`
          CSS que le ressort écrit, et la cloche sonnerait la tête en bas pour
          le joueur d'en face. */}
      <g transform={`rotate(${String(-rotation)} ${String(x)} ${String(y)})`}>
        {/* Entrée en fondu court, pas en ressort : un ressort n'a pas de durée,
            et le battement de `pawn-out` démonte la cloche au bout de
            `HOLD['pawn-out']`. Avec `SPRING.badge`, elle disparaissait à demi
            transparente avant d'avoir fini d'apparaître — vérifié à l'écran le
            14 septembre 2026, trois captures d'une sortie d'écurie sans la
            moindre cloche. Les durées vivent dans `anim/tokens.ts`, et
            `anim/signatures.test.ts` les tient sous la pose. */}
        <motion.g
          data-testid="cloche-depart"
          initial={{ scale: 0.55, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: CLOCHE_ENTREE_MS / 1000, ease: 'easeOut' }}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        >
          {/* Le balancement pend de l'anse : l'origine est en haut, sinon la
              cloche pivoterait autour de sa propre taille, comme une toupie. */}
          <motion.g
            animate={{ rotate: [0, -22, 17, -9, 4, 0] }}
            transition={{
              duration: CLOCHE_BALANCEMENT_MS / 1000,
              delay: CLOCHE_ENTREE_MS / 1000,
              ease: 'easeOut',
            }}
            style={{ transformBox: 'fill-box', transformOrigin: 'top' }}
          >
            {/* L'anse, la robe, la lèvre, le battant : quatre traits suffisent à
                faire une cloche de laiton à cette taille. */}
            <path
              d={`M${String(x)} ${String(y - size * 1.05)} a${String(size * 0.24)} ${String(size * 0.24)} 0 0 1 0 ${String(size * 0.34)}`}
              fill="none"
              stroke="var(--laiton-sur-tole)"
              strokeWidth={size * 0.16}
              strokeLinecap="round"
            />
            <path
              d={
                `M${String(x - size)} ${String(y + size * 0.62)}` +
                ` q0 ${String(-size * 1.5)} ${String(size)} ${String(-size * 1.5)}` +
                ` q${String(size)} 0 ${String(size)} ${String(size * 1.5)} Z`
              }
              fill="#e8b23a"
              stroke="var(--laiton-sur-tole)"
              strokeWidth={size * 0.12}
            />
            <rect
              x={x - size * 1.12}
              y={y + size * 0.62}
              width={size * 2.24}
              height={size * 0.3}
              rx={size * 0.15}
              fill="#e8b23a"
              stroke="var(--laiton-sur-tole)"
              strokeWidth={size * 0.1}
            />
            <circle cx={x} cy={y + size * 1.08} r={size * 0.2} fill="var(--laiton-sur-tole)" />
          </motion.g>
        </motion.g>
      </g>
    </g>
  );
}

/** Étoile à cinq branches, centrée, pour marquer l'arrivée. */
function starPath(center: Point, outer: number, inner: number): string {
  const points = Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = (Math.PI * index) / 5 - Math.PI / 2;
    return `${String(center.x + Math.cos(angle) * radius)},${String(center.y + Math.sin(angle) * radius)}`;
  });
  return `M${points.join('L')}Z`;
}

/** Case d'arrivée d'un coup offert : elle s'allume et se clique. */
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
  const size = TILE * (aimed ? 1.16 : 1.04);
  const eats = move.captures !== null;

  return (
    <g
      style={{ cursor: 'pointer' }}
      role="button"
      aria-label={`Jouer le cheval ${String(move.pawn + 1)}`}
      onClick={onPick}
      onPointerEnter={() => onAim(true)}
      onPointerLeave={() => onAim(false)}
    >
      <motion.rect
        x={point.x - size / 2}
        y={point.y - size / 2}
        width={size}
        height={size}
        rx={CELL * 0.22}
        fill={eats ? 'var(--danger)' : camp.color}
        stroke={eats ? DANGER_SUR_TOLE : ENCRE_SUR_TOLE}
        strokeWidth={0.7}
        animate={{ fillOpacity: aimed ? 0.78 : [0.4, 0.85, 0.4] }}
        transition={
          aimed ? { duration: 0.15 } : { duration: 1.2, repeat: Infinity, ease: 'easeInOut' }
        }
      />
      {/* Un anneau qui s'ouvre depuis la case : le mouvement attire l'oeil là où
          il faut cliquer, même quand quatre cases s'allument en même temps. */}
      <motion.circle
        cx={point.x}
        cy={point.y}
        fill="none"
        stroke={eats ? DANGER_SUR_TOLE : ENCRE_SUR_TOLE}
        strokeWidth={0.45}
        // Rayon de départ explicite : sans lui, le premier rendu écrit
        // r="undefined" dans le DOM avant que l'animation ne prenne la main.
        r={TILE * 0.5}
        initial={{ r: TILE * 0.5, opacity: 0.9 }}
        animate={{ r: [TILE * 0.5, TILE * 1.05], opacity: [0.9, 0] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
      />
      {/*
        Cible de clic : la case seule est trop petite au doigt.
        `0.86` plutôt que `0.72` — sur un plateau de 374 px, la maille vaut
        22 px et la cible passe ainsi de 31 à 37 px. On ne va pas au-delà :
        à `1.0`, deux destinations voisines commenceraient à se recouvrir et
        l'on jouerait le mauvais cheval, ce qui est pire que de viser. Les
        derniers pixels manquants sont rattrapés par les boutons de coup en
        bas d'écran (voir `MoveChoice` dans `Table.tsx`).
      */}
      <circle cx={point.x} cy={point.y} r={CELL * 0.86} fill="transparent" />
    </g>
  );
}

/** Le trajet exact du coup visé, tel que le serveur l'a calculé (D12). */
function AimPath({ move, quadrant }: { move: LegalMove; quadrant: number }) {
  const camp = campOf(quadrant);
  const points = [move.from, ...move.path]
    .filter((position) => position !== STABLE)
    .map((position) => positionXY(quadrant, position, move.pawn));
  if (points.length < 2) return null;

  return (
    <g>
      <motion.polyline
        points={points.map((point) => `${String(point.x)},${String(point.y)}`).join(' ')}
        fill="none"
        stroke={camp.onTole}
        strokeWidth={0.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="1.8 1.4"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.9 }}
        transition={{ duration: 0.32, ease: 'easeOut' }}
      />
      {points.slice(1).map((point, index) => (
        <motion.circle
          key={`dot-${String(index)}`}
          cx={point.x}
          cy={point.y}
          r={PAWN_RADIUS * 0.34}
          fill={camp.onTole}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 0.85, scale: 1 }}
          transition={{ delay: 0.03 * index, duration: 0.18 }}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        />
      ))}
    </g>
  );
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
 * - La victime d'une prise, dès l'arrivée du mangeur : il se pose au centre
 *   de la case, pas décalé de 16 px au-dessus d'elle.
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

/**
 * Le geste d'un cheval à ce battement : un pas, un saut par-dessus, une
 * sortie d'écurie, une éjection — ou rien (`null`).
 */
function travelFor(
  beat: BeatView | null,
  placement: Placement,
  occupied: ReadonlySet<string>,
): PawnTravel | null {
  if (beat === null) return null;
  const event = beat.event;
  const self = 'pawn' in event && event.seat === placement.seat && event.pawn === placement.pawn;
  if (event.type === 'pawn-moved' && self) {
    const key = occupancyKey(placement.quadrant, placement.position, placement.pawn);
    const over = beat.step !== undefined && beat.step.index < beat.step.count - 1 && occupied.has(key);
    return { kind: over ? 'saut' : 'pas', ms: Math.max(60, Math.round(Math.min(beat.hold, PACE.step) * 0.92)) };
  }
  if (event.type === 'pawn-out' && self) return { kind: 'sortie', ms: Math.round(Math.min(beat.hold * 0.7, 320)) };
  if (event.type === 'pawn-home' && self) return { kind: 'pas', ms: Math.round(Math.min(beat.hold * 0.4, 300)) };
  if (event.type === 'pawn-captured' && self) return { kind: 'prise', ms: Math.round(Math.min(beat.hold - 160, 650)) };
  return null;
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

function accentFor(beat: BeatView | null, seat: number, pawn: number): PawnAccent | null {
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
      return event.seat === seat && event.pawn === pawn
        ? { id: beat.id, type: event.type }
        : null;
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
