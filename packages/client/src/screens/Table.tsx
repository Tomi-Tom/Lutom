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
import { useState, type ReactNode } from 'react';

import { dedupeEquivalentMoves, type LegalMove, type RoomView } from '@lutom/engine';
import { BoutonSon } from '@tombp/arcade';

import { OPTION_COPY, type Camp } from '../anim/tokens.js';
import { AnnouncementSlot } from '../components/Annonces.js';
import { Board } from '../components/Board.js';
import { GameOver, NotSeated, TablePaused } from '../components/Overlays.js';
import { SeatPanel } from '../components/SeatPanel.js';
import { describeTarget } from './moveLabels.js';
import { TurnBanner } from '../components/TurnBanner.js';
import { AmbianceToggle } from '../components/AmbianceToggle.js';
import { move as playPawn, leaveTable, roll as rollDice } from '../lib/actions.js';
import { seatSide, useSquareArea, useViewport, type Side } from '../lib/layout.js';
import { campAtSeat, nameAtSeat, selectMe, useStore, withShownTurn } from '../lib/store.js';

/**
 * Encombrement réservé à un panneau de joueur autour du plateau, en pixels.
 *
 * Ces trois nombres et la largeur imposée aux panneaux disent la même chose :
 * ils se modifient ensemble, sinon le plateau déborde sur les panneaux ou
 * s'arrête trop tôt.
 *
 * La hauteur est le nombre qui décidait de tout. Le carré du plateau vaut
 * `min(largeur − 2·(SEAT_WIDTH + GAP), hauteur − 2·(SEAT_HEIGHT + GAP))`, et
 * sur 1280 × 800 c'est toujours la hauteur qui gagne : deux panneaux de 84 px
 * réservés en haut et en bas ramenaient le plateau à 407 px, soit 51 % de la
 * hauteur de l'écran, alors que 420 px de largeur restaient inemployés. Les
 * panneaux du haut et du bas passent donc en ardoise fine — le même
 * `SeatPanel`, dans sa forme resserrée — et le plateau récupère la hauteur.
 */
const SEAT_WIDTH = 168;
/** L'ardoise fine du haut et du bas : la forme resserrée du panneau, mesurée. */
const SEAT_HEIGHT = 60;
const SEAT_GAP = 8;

/** Les évènements où un cheval bouge : le choix est fait, la table raconte. */
const PAWN_EVENTS: ReadonlySet<string> = new Set([
  'pawn-out',
  'pawn-moved',
  'pawn-bounced',
  'pawn-captured',
  'pawn-home',
]);

export function Table({ room }: { room: RoomView }) {
  const game = useStore((state) => state.game);
  const pawns = useStore((state) => state.pawns);
  const beat = useStore((state) => state.beat);
  const roll = useStore((state) => state.roll);
  const syncing = useStore((state) => state.syncing);
  const shown = useStore((state) => state.shown);
  const clockOffset = useStore((state) => state.clockOffset);
  const playerId = useStore((state) => state.playerId);
  const { compact } = useViewport();
  // Le cheval désigné : partagé entre le plateau et les boutons de coup.
  const [aim, setAim] = useState<number | null>(null);
  // Mesuré avant toute sortie anticipée : les hooks ne se sautent pas.
  const area = useSquareArea(2 * (SEAT_WIDTH + SEAT_GAP), 2 * (SEAT_HEIGHT + SEAT_GAP));

  const me = selectMe({ room, playerId });

  // Une table peut tourner sans nous : spectateur, place perdue, lien partagé
  // après le lancement. On ne montre alors rien du jeu, plutôt qu'un plateau
  // muet dont on ne saurait pas quoi faire.
  if (game === null) return <NotSeated room={room} />;

  const mySeat = game.seat;
  const myQuadrant = game.quadrants[mySeat] ?? 0;
  const standIn = me?.standIn ?? false;
  // Deux tours, comme deux positions : `game` dit qui **peut** agir, le tour
  // affiché (`told`) dit à qui la table **raconte** que c'est. Tout ce qui se
  // voit — bandeau, panneau actif, cadre du plateau, minuterie — lit le
  // second ; seule l'autorisation d'agir lit le premier.
  const told = withShownTurn(game, shown);
  const playing = told.status === 'playing';
  const mine = playing && told.current === mySeat && !standIn;
  const ready = game.status === 'playing' && game.current === mySeat && !standIn && !syncing;
  const moves = ready && game.phase === 'await-move' ? dedupeEquivalentMoves(game.legalMoves) : [];
  // La minuterie ne court que pour le tour que l'on voit, une fois le récit
  // rattrapé : le serveur arme son échéance à la fin de l'affichage.
  const timerWaiting = syncing || told.current !== game.current;

  const seats = Array.from({ length: game.playerCount }, (_, seat) => seat);
  const sideOf = (seat: number): Side => seatSide(game.quadrants[seat] ?? seat, myQuadrant);
  const seatsOn = (side: Side): number[] => seats.filter((seat) => sideOf(seat) === side);

  // `mince` : les rangées du haut et du bas, qui coûtent de la hauteur au
  // plateau et n'ont donc pas droit à la forme large.
  const panel = (seat: number, mince = false) => (
    <div key={seat} style={compact ? undefined : { width: SEAT_WIDTH }}>
      <SeatPanel
        player={room.players.find((player) => player.seat === seat)}
        camp={campAtSeat(game, seat)}
        positions={pawns[seat] ?? []}
        isTurn={playing && told.current === seat}
        isMe={seat === mySeat}
        compact={compact || mince}
        deadline={room.turnDeadline}
        timerWaiting={timerWaiting}
        offset={clockOffset}
        turnDurationMs={room.turnDurationMs}
        roll={roll !== null && roll.settled && roll.seat === seat ? roll : null}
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
      aim={moves.some((candidate) => candidate.pawn === aim) ? aim : null}
      onAimChange={setAim}
    />
  );

  const banner = (
    <TurnBanner
      game={told}
      room={room}
      camp={campAtSeat(game, told.current)}
      name={nameAtSeat(room, told.current)}
      roll={roll}
      mine={mine}
      offset={clockOffset}
      timerWaiting={timerWaiting}
      acting={beat !== null && PAWN_EVENTS.has(beat.event.type)}
    />
  );

  const actions = (
    <ActionZone
      playing={playing}
      mine={mine}
      standIn={standIn}
      rolling={told.phase === 'await-roll'}
      syncing={syncing}
      moves={moves}
      camp={campAtSeat(game, mySeat)}
      onPick={(pawn) => void playPawn(pawn)}
      onAim={setAim}
    />
  );

  return (
    /* `h-[100dvh]` : sur mobile, `100%` se règle sur la fenêtre barre d'adresse
       dépliée. Le bouton « Lancer le dé », posé au ras du bas, se retrouvait
       alors sous la barre du navigateur tant qu'on n'avait pas fait défiler —
       or cet écran ne défile pas, donc il restait inatteignable. */
    <div className="turf relative flex h-[100dvh] min-h-full flex-col overflow-hidden">
      {/* En 16:9, l'en-tête flotte dans les coins : il ne coûte plus de
          hauteur au plateau, qui commande tout. Au téléphone, il garde sa bande. */}
      <header
        className={`lutom-marge-cotes lutom-marge-haute z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 py-1.5 ${compact ? 'relative' : 'pointer-events-none absolute inset-x-0 top-0 [&>*]:pointer-events-auto'}`}
      >
        <div className="flex items-center gap-2">
          <span
            className="tnum rounded-lg px-2 py-1 text-sm font-bold tracking-[0.16em]"
            style={{ background: 'rgb(4 16 12 / 0.4)', color: 'var(--laiton-sur-ardoise)' }}
          >
            {room.code}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <TablePaused room={room} />
          {/* En haut, jamais dans `.lutom-actions` : la bande basse est
              réservée au geste de jeu (docs/mobile.md, « rien de dangereux sur
              le trajet du pouce »). */}
          <AmbianceToggle />
          <BoutonSon />
          <button
            type="button"
            onClick={() => void leaveTable()}
            className="min-h-11 rounded-lg px-3 py-1.5 text-xs font-bold transition"
            style={{ background: 'rgb(4 16 12 / 0.35)', color: 'var(--ink-lo)' }}
          >
            Quitter
          </button>
        </div>
      </header>

      {compact ? (
        /* Téléphone : trois bandes empilées (voir `.lutom-corps` dans la
           feuille de style), la bande d'action de hauteur fixe. */
        <main className="lutom-corps lutom-marge-cotes lutom-marge-basse relative z-10 min-h-0 flex-1">
          <div className="lutom-sieges flex flex-wrap justify-center gap-1.5">
            {seats.map((seat) => panel(seat))}
          </div>
          <AnnouncementSlot compact />
          <div ref={area.ref} className="lutom-plateau flex min-h-0 items-center justify-center">
            {/* Sans panneaux autour, le SVG se débrouille seul : sa `viewBox`
                carrée le centre et le met à l'échelle sans qu'on mesure rien. */}
            {board}
          </div>
          {/* Au téléphone, le dé roule sur la bande d'action, neutralisée pendant
              le jet, et plus sur l'angle du plateau. */}
          <div data-de-ancre="" className="lutom-actions mx-auto flex w-[min(28rem,100%)] flex-col gap-2">
            {banner}
            {actions}
          </div>
        </main>
      ) : (
        /* 16:9 : le plateau et ses quatre sièges à gauche, à 80-87 % de la
           hauteur ; à droite une colonne fixe pour le dé, le tour et le geste.
           Toutes les bandes ont une hauteur fixe : rien ne pousse le plateau. */
        <main className="lutom-large relative z-10 min-h-0 flex-1">
          <div ref={area.ref} className="lutom-large-plateau flex min-h-0 items-center justify-center">
            {/* Le plateau est un carré mesuré, et les panneaux se rangent
                autour de lui plutôt qu'aux bords de l'écran : à un mètre du
                jeu, un panneau ne se relie plus à sa couleur. */}
            <div className="relative" style={{ width: area.side, height: area.side }}>
              {board}
              <SeatRow className="bottom-full left-1/2 mb-2 -translate-x-1/2 flex-row">
                {seatsOn('top').map((seat) => panel(seat, true))}
              </SeatRow>
              <SeatRow className="top-1/2 right-full mr-2 -translate-y-1/2 flex-col">
                {seatsOn('left').map((seat) => panel(seat))}
              </SeatRow>
              <SeatRow className="top-1/2 left-full ml-2 -translate-y-1/2 flex-col">
                {seatsOn('right').map((seat) => panel(seat))}
              </SeatRow>
              <SeatRow className="top-full left-1/2 mt-2 -translate-x-1/2 flex-row">
                {seatsOn('bottom').map((seat) => panel(seat, true))}
              </SeatRow>
            </div>
          </div>
          <aside className="lutom-colonne flex min-h-0 flex-col justify-center gap-3" aria-label="Le tour">
            {/* La piste du dé : il roule ici, à côté du plateau, jamais dessus
                ni dans un coin d'écran (la scène vit à la racine et vient se
                poser sur cette ancre). */}
            <div data-de-ancre="" className="piste-de" aria-hidden="true" />
            {banner}
            {actions}
            <AnnouncementSlot compact={false} />
            <ActiveOptions room={room} />
          </aside>
        </main>
      )}

      {/* La fin s'ouvre sur le récit, pas sur l'état : le cheval gagnant
          marche, rentre au centre, la table fête la victoire le temps de
          `PACE.gameEnd`, et seulement ensuite le tableau se pose. Lue sur
          `game.status`, elle couvrait le dernier coup dès son premier pas. */}
      <AnimatePresence>
        {shown?.status === 'finished' && (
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
  moves,
  camp,
  onPick,
  onAim,
}: {
  playing: boolean;
  mine: boolean;
  standIn: boolean;
  rolling: boolean;
  syncing: boolean;
  moves: readonly LegalMove[];
  camp: Camp;
  onPick: (pawn: number) => void;
  onAim: (pawn: number | null) => void;
}) {
  const moveCount = moves.length;
  if (!playing) {
    return <div className="h-13" aria-hidden="true" />;
  }

  if (standIn) {
    return (
      <p
        className="grid h-13 place-items-center rounded-2xl px-4 text-center text-sm font-semibold"
        style={{ background: 'rgb(4 16 12 / 0.3)', color: 'var(--ink-mid)' }}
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
        className="laiton sheen relative h-13 w-full overflow-hidden rounded-2xl text-lg font-bold"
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

  if (moveCount === 0 || moveCount === 1) {
    return (
      <p
        className="grid h-13 place-items-center rounded-2xl px-4 text-center text-sm font-bold"
        style={{ background: 'rgb(232 178 58 / 0.14)', color: 'var(--laiton-sur-ardoise)' }}
      >
        {moveCount === 0
          ? 'Aucun coup possible — la main passe'
          : 'Un seul coup possible : il part tout seul'}
      </p>
    );
  }

  return <MoveChoice moves={moves} camp={camp} onPick={onPick} onAim={onAim} />;
}

/**
 * Le choix du cheval, deux fois plutôt qu'une.
 *
 * Sur le plateau, un cheval fait environ sept pixels de rayon au téléphone :
 * même avec une cible de clic élargie, on reste sous les 44 px, et on ne peut
 * pas l'élargir davantage sans que deux chevaux voisins se disputent le même
 * doigt. Élargir les pions, c'est brouiller le plateau ; élargir les cibles,
 * c'est jouer le mauvais cheval.
 *
 * On sort donc le choix du plateau : un bouton par coup possible, en bas de
 * l'écran, là où le pouce arrive. Le plateau garde ses cases allumées et son
 * trajet en aperçu — c'est lui qui **montre** —, et la barre du bas **décide**.
 * Les deux chemins mènent au même `onPick` ; aucun n'est un raccourci de
 * l'autre.
 *
 * Les boutons ne s'affichent qu'à partir de deux coups : à un seul, le jeu le
 * joue tout seul (voir `useAutoPace`), et il n'y a rien à choisir.
 */
function MoveChoice({
  moves,
  camp,
  onPick,
  onAim,
}: {
  moves: readonly LegalMove[];
  camp: Camp;
  onPick: (pawn: number) => void;
  onAim: (pawn: number | null) => void;
}) {
  return (
    <div
      className="flex h-13 items-stretch justify-center gap-2"
      role="group"
      aria-label="Coups possibles"
    >
      {moves.map((move) => {
        const eats = move.captures !== null;
        return (
          <button
            key={move.pawn}
            type="button"
            onClick={() => onPick(move.pawn)}
            // Survoler ou parcourir au clavier un bouton allume son cheval
            // sur le plateau et y trace le trajet : le bouton désigne un pion.
            onPointerEnter={() => onAim(move.pawn)}
            onPointerLeave={() => onAim(null)}
            onFocus={() => onAim(move.pawn)}
            onBlur={() => onAim(null)}
            // `basis-0` : les quatre coups tiennent sur une seule rangée, de la
            // même hauteur que le bouton « Lancer le dé » qu'ils remplacent. Une
            // deuxième rangée rétrécirait le plateau d'un coup au milieu du
            // tour, et un plateau qui change de taille pendant qu'on décide est
            // insupportable. En dessous de 4,75 rem par bouton, on préfère
            // encore le repli sur deux rangées à un libellé illisible.
            className="flex h-13 min-w-0 flex-1 basis-0 flex-col items-center justify-center overflow-hidden rounded-2xl px-1.5 py-1 text-sm leading-tight font-bold"
            style={{
              background: eats ? 'rgb(224 80 63 / 0.22)' : 'rgb(232 178 58 / 0.16)',
              boxShadow: `inset 0 0 0 1.5px ${eats ? 'var(--danger)' : camp.color}`,
              color: 'var(--ink-hi)',
            }}
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {/* Le même jeton que sur le plateau : même couleur, même numéro. */}
              <span
                className="lacquer grid size-5 shrink-0 place-items-center text-[11px] leading-none font-extrabold"
                style={{
                  background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})`,
                  color: camp.ink,
                  boxShadow: 'inset 0 0 0 1.5px #10181f',
                }}
                aria-hidden="true"
              >
                <span className="relative z-10">{move.pawn + 1}</span>
              </span>
              {/* À trois ou quatre coups, la colonne est étroite : le jeton suffit. */}
              {moves.length <= 2 ? `Cheval ${String(move.pawn + 1)}` : <span className="sr-only">{`Cheval ${String(move.pawn + 1)}`}</span>}
            </span>
            <span
              className="w-full truncate text-center text-[11px] leading-tight font-semibold"
              style={{ color: eats ? 'var(--danger)' : 'var(--ink-mid)' }}
            >
              {eats ? `mange · ${describeTarget(move.to)}` : describeTarget(move.to)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Les variantes réellement actives, en clair, sans avoir à retourner au salon. */
function ActiveOptions({ room }: { room: RoomView }) {
  const active = OPTION_COPY.filter((copy) => room.options[copy.id]);
  if (active.length === 0) {
    return (
      <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-lo)' }}>
        aucune variante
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
          style={{ background: 'rgb(232 178 58 / 0.16)', color: 'var(--laiton-sur-ardoise)' }}
        >
          {copy.label}
        </span>
      ))}
    </span>
  );
}
