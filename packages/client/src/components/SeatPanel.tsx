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
import { CHEVAUX } from '../grenier/sprites.gen.js';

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

  const sprite = CHEVAUX[camp.quadrant];
  const enJeu = positions.length;

  return (
    <div
      className={`fiche${isTurn ? ' fiche-active' : ''}${compact ? ' fiche-compacte' : ''}`}
      data-moi={isMe ? 'oui' : 'non'}
      style={{ ['--camp' as string]: camp.color, ['--camp-papier' as string]: camp.onPaper, opacity: player?.connected === false ? 0.72 : 1 }}
    >
      <span className="fiche-punaise" aria-hidden="true" />
      {sprite !== undefined && <img className="fiche-pion" src={sprite.src} alt="" aria-hidden="true" />}
      <span className="fiche-nom">
        {name}
        {isMe && <span className="fiche-vous"> (vous)</span>}
      </span>
      <span className="fiche-camp">
        {camp.label}
        <span className="fiche-filets" title={`${String(camp.filets)} filet${camp.filets > 1 ? 's' : ''} sur le pion`}>
          {camp.filets === 0 ? 'uni' : `${'|'.repeat(camp.filets)}`}
        </span>
        {player?.isBot === true && <Tag>robot</Tag>}
        {player?.standIn === true && <Tag tone="danger">remplacé</Tag>}
        {player?.connected === false && player.isBot !== true && <Tag tone="danger">absent</Tag>}
      </span>

      {/* Un pion par cheval : le camp se lit sans compter, l'étoile dit
          « celui-là est rentré ». */}
      <span className="fiche-chevaux">
        {positions.map((position, pawn) => (
          <PawnPip key={`${String(pawn)}-${position === HOME ? 'home' : 'run'}`} position={position} camp={camp} />
        ))}
        <span className="fiche-compte">
          au centre {homeCount} sur {enJeu}
        </span>
      </span>
      <span className="fiche-progres" aria-hidden="true">
        <motion.span
          animate={{ width: `${String(ratio * 100)}%` }}
          transition={SPRING.panel}
        />
      </span>

      {isTurn && roll !== null && (
        <span className="fiche-de">
          <DieFace key={roll.id} value={roll.value} camp={camp} size={compact ? 22 : 28} />
        </span>
      )}

      {isTurn && (
        <TimerBar
          deadline={deadline}
          waiting={timerWaiting}
          offset={offset}
          totalMs={turnDurationMs}
          accent={camp.color}
          label={`Temps restant pour ${name}`}
          height={3}
        />
      )}
    </div>
  );
}

/** État d'un cheval en une pastille : écurie (rond vide), piste, échelle, centre (étoile). */
function PawnPip({ position, camp }: { position: number; camp: Camp }) {
  const home = position === HOME;
  const stable = position === STABLE;
  const ladder = isOnLadder(position);
  return (
    <motion.span
      initial={{ scale: home ? 1.7 : 0.7 }}
      animate={{ scale: 1 }}
      transition={SPRING.badge}
      className={`fiche-pip${home ? ' fiche-pip-centre' : stable ? ' fiche-pip-ecurie' : ladder ? ' fiche-pip-echelle' : ''}`}
      style={{ ['--camp' as string]: camp.color }}
      title={home ? 'rentré' : stable ? 'à l’écurie' : ladder ? 'dans l’échelle' : 'en piste'}
    >
      {home ? '★' : ''}
    </motion.span>
  );
}

function Tag({ children, tone }: { children: string; tone?: 'danger' }) {
  return <span className={`fiche-tag${tone === 'danger' ? ' fiche-tag-alerte' : ''}`}>{children}</span>;
}
