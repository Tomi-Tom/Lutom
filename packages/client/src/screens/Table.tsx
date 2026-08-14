/**
 * L'écran de jeu : le plateau, les joueurs autour, et le geste à faire.
 *
 * Deux vérités cohabitent et il ne faut jamais les confondre. `game` vient du
 * serveur, il est immédiatement à jour et c'est lui — et lui seul — qui dit ce
 * qui est jouable. `pawns` est ce qu'on *voit*, en retard du temps des
 * animations : c'est la seule source du dessin. Dessiner depuis `game.pawns`
 * montrerait l'arrivée avant le départ.
 *
 * Le tempo (barre d'espace, relance automatique, coup unique joué tout seul)
 * appartient à `App` : le redoubler ici enverrait l'action deux fois.
 */

import { AnimatePresence } from 'motion/react';
import type { ReactNode } from 'react';

import type { RoomView } from '@lutom/engine';

import { OPTION_COPY } from '../anim/tokens.js';
import { Board } from '../components/Board.js';
import { GameOver, NotSeated, TablePaused } from '../components/Overlays.js';
import { SeatPanel } from '../components/SeatPanel.js';
import { TurnBanner } from '../components/TurnBanner.js';
import { move as playPawn, leaveTable, roll as rollDice } from '../lib/actions.js';
import { seatSide, useSquareArea, useViewport, type Side } from '../lib/layout.js';
import { campAtSeat, nameAtSeat, selectMe, useStore } from '../lib/store.js';

/**
 * Encombrement réservé à un panneau de joueur autour du plateau, en pixels.
 *
 * Ces trois nombres et la largeur imposée aux panneaux disent la même chose :
 * ils se modifient ensemble, sinon le plateau déborde sur les panneaux ou
 * s'arrête trop tôt.
 */
const SEAT_WIDTH = 196;
const SEAT_HEIGHT = 84;
const SEAT_GAP = 14;

export function Table({ room }: { room: RoomView }) {
  const game = useStore((state) => state.game);
  const pawns = useStore((state) => state.pawns);
  const beat = useStore((state) => state.beat);
  const roll = useStore((state) => state.roll);
  const syncing = useStore((state) => state.syncing);
  const clockOffset = useStore((state) => state.clockOffset);
  const playerId = useStore((state) => state.playerId);
  const { compact } = useViewport();
  // Mesuré avant toute sortie anticipée : les hooks ne se sautent pas.
  const area = useSquareArea(2 * (SEAT_WIDTH + SEAT_GAP), 2 * (SEAT_HEIGHT + SEAT_GAP));

  const me = selectMe({ room, playerId });

  // Une table peut tourner sans nous : spectateur, place perdue, lien partagé
  // après le lancement. On ne montre alors rien du jeu, plutôt qu'un plateau
  // muet dont on ne saurait pas quoi faire.
  if (game === null) return <NotSeated room={room} />;

  const mySeat = game.seat;
  const myQuadrant = game.quadrants[mySeat] ?? 0;
  const playing = game.status === 'playing';
  const standIn = me?.standIn ?? false;
  const mine = playing && game.current === mySeat && !standIn;
  const ready = mine && !syncing;
  const moves = ready && game.phase === 'await-move' ? game.legalMoves : [];

  const seats = Array.from({ length: game.playerCount }, (_, seat) => seat);
  const sideOf = (seat: number): Side => seatSide(game.quadrants[seat] ?? seat, myQuadrant);
  const seatsOn = (side: Side): number[] => seats.filter((seat) => sideOf(seat) === side);

  const panel = (seat: number) => (
    <div key={seat} style={compact ? undefined : { width: SEAT_WIDTH }}>
      <SeatPanel
        player={room.players.find((player) => player.seat === seat)}
        camp={campAtSeat(game, seat)}
        positions={pawns[seat] ?? []}
        isTurn={playing && game.current === seat}
        isMe={seat === mySeat}
        compact={compact}
        deadline={room.turnDeadline}
        offset={clockOffset}
        turnDurationMs={room.turnDurationMs}
        roll={roll !== null && roll.seat === seat ? roll : null}
      />
    </div>
  );

  const board = (
    <Board
      game={game}
      pawns={pawns}
      moves={moves}
      beat={beat}
      awaiting={mine}
      onPick={(pawn) => void playPawn(pawn)}
    />
  );

  return (
    <div className="wood relative flex h-full min-h-full flex-col overflow-hidden">
      <header className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2">
          <span
            className="tnum rounded-lg px-2 py-1 text-sm font-bold tracking-[0.16em]"
            style={{ background: 'rgb(10 5 2 / 0.4)', color: 'var(--brass-lit)' }}
          >
            {room.code}
          </span>
          {!compact && <ActiveOptions room={room} />}
        </div>

        <div className="flex items-center gap-2">
          <TablePaused room={room} />
          <button
            type="button"
            onClick={() => void leaveTable()}
            className="rounded-lg px-3 py-1.5 text-xs font-bold transition hover:brightness-125"
            style={{ background: 'rgb(10 5 2 / 0.35)', color: 'var(--ink-lo)' }}
          >
            Quitter
          </button>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col gap-2 px-2 pb-2 sm:px-4 sm:pb-3">
        {compact && (
          <div className="flex shrink-0 flex-wrap justify-center gap-1.5">{seats.map(panel)}</div>
        )}

        {/* Le plateau est un carré mesuré, et les panneaux se rangent autour de
            lui plutôt qu'aux bords de l'écran : à un mètre du jeu, un panneau
            ne se relie plus à sa couleur. */}
        <div ref={area.ref} className="flex min-h-0 flex-1 items-center justify-center">
          {compact ? (
            // Sans panneaux autour, le SVG se débrouille seul : sa `viewBox`
            // carrée le centre et le met à l'échelle sans qu'on mesure rien.
            board
          ) : (
            <div className="relative" style={{ width: area.side, height: area.side }}>
              {board}
              <SeatRow className="bottom-full left-1/2 mb-3 -translate-x-1/2 flex-row">
                {seatsOn('top').map(panel)}
              </SeatRow>
              <SeatRow className="top-1/2 right-full mr-3 -translate-y-1/2 flex-col">
                {seatsOn('left').map(panel)}
              </SeatRow>
              <SeatRow className="top-1/2 left-full ml-3 -translate-y-1/2 flex-col">
                {seatsOn('right').map(panel)}
              </SeatRow>
              <SeatRow className="top-full left-1/2 mt-3 -translate-x-1/2 flex-row">
                {seatsOn('bottom').map(panel)}
              </SeatRow>
            </div>
          )}
        </div>

        <div className="mx-auto flex w-[min(28rem,100%)] shrink-0 flex-col gap-2">
          <TurnBanner
            game={game}
            room={room}
            camp={campAtSeat(game, game.current)}
            name={nameAtSeat(room, game.current)}
            roll={roll}
            mine={mine}
            offset={clockOffset}
          />
          <ActionZone
            playing={playing}
            mine={mine}
            standIn={standIn}
            rolling={game.phase === 'await-roll'}
            syncing={syncing}
            moveCount={moves.length}
          />
        </div>
      </main>

      <AnimatePresence>
        {game.status === 'finished' && (
          <GameOver
            key="game-over"
            game={game}
            room={room}
            isHost={me?.isHost ?? false}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Une rangée de panneaux accrochée à un bord du plateau. */
function SeatRow({ className, children }: { className: string; children: ReactNode }) {
  return <div className={`absolute flex gap-2 ${className}`}>{children}</div>;
}

/**
 * Le geste attendu, et rien d'autre.
 *
 * Le bouton reste à sa place même quand ce n'est pas notre tour : une zone qui
 * apparaît et disparaît fait sauter tout ce qui l'entoure à chaque tour de
 * table, et on finit par cliquer à côté.
 */
function ActionZone({
  playing,
  mine,
  standIn,
  rolling,
  syncing,
  moveCount,
}: {
  playing: boolean;
  mine: boolean;
  standIn: boolean;
  rolling: boolean;
  syncing: boolean;
  moveCount: number;
}) {
  if (!playing) {
    return <div className="h-13" aria-hidden="true" />;
  }

  if (standIn) {
    return (
      <p
        className="grid h-13 place-items-center rounded-2xl px-4 text-center text-sm font-semibold"
        style={{ background: 'rgb(10 5 2 / 0.3)', color: 'var(--ink-mid)' }}
      >
        Un robot tient votre place — il vous la rend dès que possible.
      </p>
    );
  }

  if (!mine) {
    return (
      <p
        className="grid h-13 place-items-center text-center text-sm"
        style={{ color: 'var(--ink-lo)' }}
      >
        La table joue — votre tour arrive.
      </p>
    );
  }

  if (rolling) {
    return (
      <button
        type="button"
        onClick={() => void rollDice()}
        disabled={syncing}
        // Le raccourci Espace, la relance automatique et le coup unique joué
        // tout seul vivent dans `App` : ce bouton ne fait que le geste explicite.
        aria-keyshortcuts="Space"
        className="brass sheen relative h-13 w-full overflow-hidden rounded-2xl text-lg font-bold"
      >
        Lancer le dé
        <span className="ml-2 text-xs font-semibold opacity-70">ou Espace</span>
      </button>
    );
  }

  // Tant que l'affichage n'a pas rattrapé le serveur, aucune case n'est
  // allumée : promettre un cheval à toucher ferait passer l'attente pour une
  // panne. On dit ce qui se passe vraiment.
  if (syncing) {
    return (
      <p
        className="grid h-13 place-items-center text-center text-sm"
        style={{ color: 'var(--ink-lo)' }}
      >
        Le dé se pose…
      </p>
    );
  }

  return (
    <p
      className="grid h-13 place-items-center rounded-2xl px-4 text-center text-sm font-bold"
      style={{ background: 'rgb(213 156 51 / 0.14)', color: 'var(--brass-lit)' }}
    >
      {moveCount === 0
        ? 'Aucun coup possible — la main passe'
        : moveCount === 1
          ? 'Un seul coup possible : il part tout seul'
          : 'Touchez un cheval qui s’allume'}
    </p>
  );
}

/** Les variantes réellement actives, en clair, sans avoir à retourner au salon. */
function ActiveOptions({ room }: { room: RoomView }) {
  const active = OPTION_COPY.filter((copy) => room.options[copy.id]);
  if (active.length === 0) {
    return (
      <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-lo)' }}>
        règles classiques
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1">
      {active.map((copy) => (
        <span
          key={copy.id}
          title={copy.hint}
          className="rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-[0.04em] uppercase"
          style={{ background: 'rgb(213 156 51 / 0.16)', color: 'var(--brass-lit)' }}
        >
          {copy.label}
        </span>
      ))}
    </span>
  );
}
