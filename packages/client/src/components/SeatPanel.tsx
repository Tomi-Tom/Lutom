/**
 * Un joueur autour du plateau.
 *
 * Le panneau répond à trois questions et pas une de plus : qui est-ce, où en
 * sont ses chevaux, et le temps qu'il lui reste. La position exacte des pions
 * est sur le plateau ; ici on veut l'état d'avancement, celui qui se compare
 * d'un coup d'oeil entre quatre panneaux.
 */

import { motion } from 'motion/react';

import { HOME, isOnLadder, STABLE, type PlayerInfo } from '@lutom/engine';

import { SPRING, type Camp } from '../anim/tokens.js';
import { progressRatio } from '../lib/layout.js';
import type { RollView } from '../lib/store.js';
import { TimerBar } from './TimerBar.js';
import { DieFace } from './TurnBanner.js';

export interface SeatPanelProps {
  player: PlayerInfo | undefined;
  camp: Camp;
  /** Positions **affichées** des chevaux de ce camp. */
  positions: readonly number[];
  isTurn: boolean;
  isMe: boolean;
  /** Panneau resserré : il n'y a plus la place d'entourer le plateau. */
  compact: boolean;
  deadline: number | null;
  /** Le récit n'a pas rattrapé le serveur : la barre attend, pleine. */
  timerWaiting?: boolean;
  offset: number | null;
  turnDurationMs: number;
  /** Lancer mis en scène s'il appartient à ce siège, `null` sinon. */
  roll: RollView | null;
}

export function SeatPanel({
  player,
  camp,
  positions,
  isTurn,
  isMe,
  compact,
  deadline,
  timerWaiting = false,
  offset,
  turnDurationMs,
  roll,
}: SeatPanelProps) {
  const name = player?.name ?? 'Place libre';
  const homeCount = positions.filter((position) => position === HOME).length;
  const ratio = progressRatio(positions);

  return (
    // Hauteur fixe, place du dé et de la minuterie réservée même hors tour :
    // le panneau grandissait de 59 à 66 px (93 à 117 en grand) quand venait le
    // tour, et les panneaux latéraux, centrés, bougeaient dans les deux sens.
    <motion.div
      data-siege=""
      className={`relative flex flex-col justify-between overflow-hidden rounded-2xl ${compact ? 'h-[60px] px-2.5 py-1.5' : 'h-[88px] px-3 py-2.5'}`}
      style={{
        background: isTurn
          ? `linear-gradient(140deg, ${camp.glow} 0%, rgb(4 16 12 / 0.45) 70%)`
          : 'rgb(4 16 12 / 0.34)',
        boxShadow: isTurn
          ? `inset 0 0 0 2px ${camp.color}, var(--lift-2)`
          : `inset 0 0 0 1px var(--line-soft)`,
        opacity: player?.connected === false ? 0.72 : 1,
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="relative shrink-0">
          {/* Halo qui respire : c'est lui qu'on voit du coin de l'oeil quand on
              cherche à qui la table appartient à cet instant. */}
          {isTurn && (
            <span
              className="anim-breathe absolute -inset-1.5 rounded-full"
              style={{ background: camp.glow }}
              aria-hidden="true"
            />
          )}
          <span
            className={`lacquer relative grid place-items-center font-bold ${compact ? 'size-7 text-[10px]' : 'size-9 text-[11px]'}`}
            style={{
              background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})`,
              color: camp.ink,
            }}
          >
            <span className="relative z-10">{name.slice(0, 2).toUpperCase()}</span>
          </span>
        </span>

        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className={`truncate whitespace-nowrap font-bold ${compact ? 'text-xs' : 'text-sm'}`}>
            {name}
            {isMe && (
              <span style={{ color: 'var(--ink-lo)' }} className="font-semibold">
                {' '}
                (vous)
              </span>
            )}
          </span>
          <span className="flex flex-nowrap items-center gap-1 overflow-hidden text-[10px] font-bold tracking-[0.02em] whitespace-nowrap uppercase">
            <span className="shrink-0" style={{ color: camp.onArdoise }}>{camp.short}</span>
          </span>
        </span>

        {/* La place du dé est gardée hors tour : rien ne pousse le nom. */}
        <span className="grid shrink-0 place-items-center" style={{ width: compact ? 20 : 24, height: compact ? 20 : 24 }}>
          {isTurn && roll !== null && (
            <DieFace key={roll.id} value={roll.value} camp={camp} size={compact ? 20 : 24} />
          )}
        </span>
      </div>

      {/* Un pion par cheval : le camp se lit sans compter, et le passage au
          laiton dit sans ambiguïté « celui-là est rentré ». */}
      <div className="flex items-center gap-1.5">
        <div className="flex gap-1">
          {positions.map((position, pawn) => (
            <PawnPip
              // La clé change au moment où le cheval rentre : la pastille
              // renaît, donc elle éclate, sans qu'on ait à comparer deux états.
              key={`${String(pawn)}-${position === HOME ? 'home' : 'run'}`}
              position={position}
              camp={camp}
            />
          ))}
        </div>
        <div className="carved h-1.5 flex-1 overflow-hidden rounded-full">
          <motion.div
            className="h-full rounded-full"
            style={{ background: `linear-gradient(90deg, ${camp.shade}, ${camp.color})` }}
            animate={{ width: `${String(ratio * 100)}%` }}
            transition={SPRING.panel}
          />
        </div>
        {/* Les étiquettes vivent sur cette ligne, où la barre leur cède la
            place : sur celle du nom, « ROBOT » se coupait en « ROBO ». */}
        <span className="flex shrink-0 gap-1 text-[9px] font-bold tracking-[0.04em] uppercase">
            {player?.isBot === true && <Tag>Robot</Tag>}
            {player?.standIn === true && <Tag tone="danger">Remplacé</Tag>}
            {player?.connected === false && player.isBot !== true && <Tag tone="danger">Absent</Tag>}
        </span>
        {homeCount > 0 && (
          <span className="tnum text-[11px] font-bold" style={{ color: 'var(--laiton-sur-ardoise)' }}>
            {homeCount}★
          </span>
        )}
      </div>

      {isTurn ? (
        <TimerBar
          deadline={deadline}
          waiting={timerWaiting}
          offset={offset}
          totalMs={turnDurationMs}
          accent={camp.color}
          label={`Temps restant pour ${name}`}
          height={3}
        />
      ) : (
        <div className="h-[3px]" aria-hidden="true" />
      )}
    </motion.div>
  );
}

/** État d'un cheval en une pastille : écurie, piste, échelle, centre. */
function PawnPip({ position, camp }: { position: number; camp: Camp }) {
  const home = position === HOME;
  const stable = position === STABLE;
  const ladder = isOnLadder(position);
  return (
    <motion.span
      initial={{ scale: home ? 1.7 : 0.7 }}
      animate={{ scale: 1 }}
      transition={SPRING.badge}
      className="block size-2.5 rounded-full"
      style={{
        background: home ? 'var(--laiton-sur-ardoise)' : stable ? 'transparent' : camp.color,
        boxShadow: `inset 0 0 0 ${stable ? '1.5px' : ladder ? '2px' : '0'} ${ladder ? camp.ink : camp.color}`,
        opacity: stable ? 0.55 : 1,
      }}
      title={home ? 'rentré' : stable ? 'à l’écurie' : ladder ? 'dans l’échelle' : 'en piste'}
    />
  );
}

function Tag({ children, tone }: { children: string; tone?: 'danger' }) {
  return (
    <span
      className="shrink-0 rounded px-1 py-px"
      style={{
        color: tone === 'danger' ? 'var(--danger)' : 'var(--ink-lo)',
        background: 'rgb(4 16 12 / 0.45)',
      }}
    >
      {children}
    </span>
  );
}
