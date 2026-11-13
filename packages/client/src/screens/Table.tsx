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
import { useState } from 'react';

import { dedupeEquivalentMoves, type LegalMove, type RoomView } from '@lutom/engine';
import { BoutonSon } from '@tombp/arcade';

import { OPTION_COPY, type Camp } from '../anim/tokens.js';
import { Board } from '../components/Board.js';
import { GameOver, NotSeated, TablePaused } from '../components/Overlays.js';
import { SeatPanel } from '../components/SeatPanel.js';
import { describeTarget } from './moveLabels.js';
import { TurnBanner } from '../components/TurnBanner.js';
import { AmbianceToggle } from '../components/AmbianceToggle.js';
import { Carnet } from '../grenier/Carnet.js';
import { ChoixRendu } from '../grenier/ChoixRendu.js';
import { Couvercle } from '../grenier/Couvercle.js';
import { Fete } from '../grenier/Fete.js';
import { move as playPawn, leaveTable, roll as rollDice } from '../lib/actions.js';
import { campAtSeat, nameAtSeat, selectMe, useStore, withShownTurn } from '../lib/store.js';

/**
 * Coin de la scène où se pose la fiche d'un camp : celui de son écurie, vu
 * depuis le joueur local (qui est toujours en bas, écurie en bas à gauche).
 * Les écuries se suivent dans le sens des aiguilles d'une montre.
 */
export type Coin = 'bas-gauche' | 'haut-gauche' | 'haut-droite' | 'bas-droite';
/** Les évènements où un cheval bouge : le choix est fait, la table raconte. */
const PAWN_EVENTS: ReadonlySet<string> = new Set([
  'pawn-out',
  'pawn-moved',
  'pawn-bounced',
  'pawn-captured',
  'pawn-home',
]);

const COINS: readonly Coin[] = ['bas-gauche', 'haut-gauche', 'haut-droite', 'bas-droite'];

export function coinDe(quadrant: number, localQuadrant: number): Coin {
  return COINS[(((quadrant - localQuadrant) % 4) + 4) % 4] ?? 'bas-gauche';
}

export function Table({ room }: { room: RoomView }) {
  const game = useStore((state) => state.game);
  const pawns = useStore((state) => state.pawns);
  const beat = useStore((state) => state.beat);
  const roll = useStore((state) => state.roll);
  const syncing = useStore((state) => state.syncing);
  const shown = useStore((state) => state.shown);
  const clockOffset = useStore((state) => state.clockOffset);
  const playerId = useStore((state) => state.playerId);
  // Le cheval désigné : partagé entre le plateau et les boutons de coup.
  const [aim, setAim] = useState<number | null>(null);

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
  // voit — étiquette, fiche active, rond autour de l'écurie, minuterie — lit
  // le second ; seule l'autorisation d'agir lit le premier.
  const told = withShownTurn(game, shown);
  const playing = told.status === 'playing';
  const mine = playing && told.current === mySeat && !standIn;
  const ready = game.status === 'playing' && game.current === mySeat && !standIn && !syncing;
  const moves = ready && game.phase === 'await-move' ? dedupeEquivalentMoves(game.legalMoves) : [];
  // La minuterie ne court que pour le tour que l'on voit, une fois le récit
  // rattrapé : le serveur arme son échéance à la fin de l'affichage.
  const timerWaiting = syncing || told.current !== game.current;
  // Le dé ne se lit nulle part avant d'être posé dans le couvercle.
  const settledRoll = roll !== null && roll.settled ? roll : null;

  const seats = Array.from({ length: game.playerCount }, (_, seat) => seat);

  return (
    <div className="table-grenier" data-tour-local={mine ? 'oui' : 'non'}>
      {/* L'en-tête : le code de la table, le son, le rendu, la sortie. En haut,
          jamais dans la bande d'action : rien de dangereux sur le trajet du pouce. */}
      <header className="table-entete">
        <span className="tampon-code tnum" title="Code de la table">
          {room.code}
        </span>
        <ActiveOptions room={room} />
        <span className="table-entete-droite">
          <TablePaused room={room} />
          <AmbianceToggle />
          <BoutonSon />
          <ChoixRendu />
          <button type="button" onClick={() => void leaveTable()} className="bouton-papier bouton-quitter">
            Quitter
          </button>
        </span>
      </header>

      <div className="table-plateau">
        <Board
          game={game}
          pawns={pawns}
          moves={moves}
          beat={beat}
          awaiting={mine}
          onPick={(pawn) => void playPawn(pawn)}
          turnSeat={playing ? told.current : null}
          aim={moves.some((candidate) => candidate.pawn === aim) ? aim : null}
          onAimChange={setAim}
        />
      </div>

      <div className="table-etiquette">
        <TurnBanner
          room={room}
          game={told}
          camp={campAtSeat(game, told.current)}
          name={nameAtSeat(room, told.current)}
          roll={roll}
          mine={mine}
          offset={clockOffset}
          timerWaiting={timerWaiting}
          acting={beat !== null && PAWN_EVENTS.has(beat.event.type)}
          ending={beat !== null && beat.event.type === 'game-end' ? nameAtSeat(room, beat.event.winner) : null}
        />
      </div>

      {seats.map((seat) => (
        <div key={seat} className="table-fiche" data-coin={coinDe(game.quadrants[seat] ?? seat, myQuadrant)}>
          <SeatPanel
            player={room.players.find((player) => player.seat === seat)}
            camp={campAtSeat(game, seat)}
            positions={pawns[seat] ?? []}
            isTurn={playing && told.current === seat}
            isMe={seat === mySeat}
            compact={false}
            deadline={room.turnDeadline}
            timerWaiting={timerWaiting}
            offset={clockOffset}
            turnDurationMs={room.turnDurationMs}
            roll={settledRoll !== null && settledRoll.seat === seat ? settledRoll : null}
          />
        </div>
      ))}

      <Carnet room={room} />

      <div className="table-couvercle">
        <Couvercle />
      </div>

      <div className="table-actions lutom-actions">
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
          // Ce qui se passe vraiment pendant que la table rattrape le serveur.
          syncLabel={beat === null || beat.event.type === 'dice-rolled' ? 'Le dé se pose…' : 'La table joue…'}
        />
      </div>

      <Fete />

      {/* La feuille de match s'ouvre sur le récit, pas sur l'état : le cheval
          gagnant marche, rentre au centre, la fête de victoire se joue le temps
          de `PACE.gameEnd`, et seulement ensuite la feuille se pose. Lue sur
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
  syncLabel,
}: {
  syncLabel: string;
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
    return <div className="action-vide" aria-hidden="true" />;
  }

  if (standIn) {
    return (
      <p className="action-note">Un robot tient votre place — il vous la rend dès que possible.</p>
    );
  }

  if (!mine) {
    return (
      <p className="action-note">La table joue — votre tour arrive.</p>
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
        className="bouton-lancer"
      >
        Lancer le dé
        <small>ou barre d’espace</small>
      </button>
    );
  }

  // Tant que l'affichage n'a pas rattrapé le serveur, aucune case n'est
  // allumée : promettre un cheval à toucher ferait passer l'attente pour une
  // panne. On dit ce qui se passe vraiment.
  if (syncing) {
    return (
      <p className="action-note">{syncLabel}</p>
    );
  }

  if (moveCount === 0 || moveCount === 1) {
    return (
      <p className="action-note action-note-forte">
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
    <div className="choix-coups" role="group" aria-label="Coups possibles">
      {moves.map((move) => {
        const eats = move.captures !== null;
        return (
          <button
            key={move.pawn}
            type="button"
            onClick={() => onPick(move.pawn)}
            // Survoler ou parcourir au clavier un bouton désigne son cheval :
            // il porte le même numéro sur le plateau, grossit, et son trajet
            // se trace. Le bouton désigne un pion, il ne décrit plus une case.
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
            className={`choix-coup${eats ? ' choix-coup-prise' : ''}`}
            style={{ ['--camp' as string]: camp.color }}
          >
            <span className="choix-coup-titre">
              <i className="choix-coup-numero" aria-hidden="true">
                {move.pawn + 1}
              </i>
              Cheval {move.pawn + 1}
            </span>
            <span className="choix-coup-detail">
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
    return <span className="regles-actives">aucune variante</span>;
  }
  return (
    <span className="regles-actives">
      {active.map((copy) => (
        <span key={copy.id} title={copy.hint} className="regle-active">
          {copy.label}
        </span>
      ))}
    </span>
  );
}
