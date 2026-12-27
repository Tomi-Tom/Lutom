/**
 * La partie au téléphone : on se penche sur la boîte.
 *
 * Le plateau prend toute la largeur, à plat ; les noms sont écrits sur les
 * écuries, là où sont les chevaux, au lieu d'occuper un bandeau. Le couvercle de
 * la boîte tient le bas de l'écran, à la couleur de celui qui joue : le dé, le
 * cornet, puis le choix du cheval. Tout le reste est dans le tiroir.
 *
 * Même store, même file, mêmes actions que la grande scène (`screens/Table`).
 */

import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';

import { CELL, dedupeEquivalentMoves, HOME, isOnLadder, stableCenterXY, type LegalMove, type RoomView } from '@lutom/engine';
import { BoutonSon } from '@tombp/arcade';

import { campOf, OPTION_COPY } from '../anim/tokens.js';
import { AmbianceToggle } from '../components/AmbianceToggle.js';
import { Board } from '../components/Board.js';
import { GameOver, NotSeated } from '../components/Overlays.js';
import { TimerBar } from '../components/TimerBar.js';
import { DieFace } from '../components/TurnBanner.js';
import { useLignes } from '../grenier/Carnet.js';
import { ChoixRendu } from '../grenier/ChoixRendu.js';
import { Couvercle } from '../grenier/Couvercle.js';
import { Fete } from '../grenier/Fete.js';
import { tourner } from '../grenier/peinture.js';
import { CHEVAUX } from '../grenier/sprites.gen.js';
import { leaveTable, move as jouer, roll as lancer } from '../lib/actions.js';
import { boardRotation } from '../lib/layout.js';
import { campAtSeat, nameAtSeat, selectMe, useStore, withShownTurn } from '../lib/store.js';
import { Cornet } from './Cornet.js';
import { chevalVise } from './doigt.js';
import { Feuille } from './Feuille.js';
import { useEcranAllume, useTiroir, vibrer } from './telephone.js';

const EVENEMENTS_DE_CHEVAL: ReadonlySet<string> = new Set(['pawn-out', 'pawn-moved', 'pawn-bounced', 'pawn-captured', 'pawn-home']);

/** Un choix qui vient d'apparaître sous le pouce n'est pas encore un choix. */
const GARDE_MS = 280;

export function Partie({ room }: { room: RoomView }) {
  const game = useStore((state) => state.game);
  const pawns = useStore((state) => state.pawns);
  const beat = useStore((state) => state.beat);
  const roll = useStore((state) => state.roll);
  const syncing = useStore((state) => state.syncing);
  const shown = useStore((state) => state.shown);
  const clockOffset = useStore((state) => state.clockOffset);
  const playerId = useStore((state) => state.playerId);
  const connected = useStore((state) => state.connected);
  const local = useStore((state) => state.local);
  const [aim, setAim] = useState<number | null>(null);
  const tiroir = useTiroir<'boite'>();
  const lignes = useLignes(room);
  const me = selectMe({ room, playerId });
  const enJeu = game !== null && shown?.status !== 'finished';
  useEcranAllume(enJeu);
  useTressaillements();

  const moves = useMemo(() => {
    if (game === null || syncing || game.status !== 'playing' || game.phase !== 'await-move') return [];
    return game.current === game.seat && me?.standIn !== true ? dedupeEquivalentMoves(game.legalMoves) : [];
  }, [game, syncing, me?.standIn]);

  if (game === null) return <NotSeated room={room} />;

  const told = withShownTurn(game, shown);
  const playing = told.status === 'playing';
  const joueur = room.players.find((player) => player.seat === told.current);
  const standIn = me?.standIn ?? false;
  // Autour d'un seul téléphone, toute personne assise est « vous » à son tour.
  const mine = playing && !standIn && (local ? joueur?.isBot === false : told.current === game.seat);
  const joignable = local || connected;
  const pret =
    joignable && game.status === 'playing' && game.current === game.seat && game.phase === 'await-roll' && !standIn && !syncing;
  const waiting = syncing || told.current !== game.current;
  const camp = campAtSeat(game, told.current);
  const nom = nameAtSeat(room, told.current);
  const bas = game.quadrants[local ? 0 : game.seat] ?? 0;
  const rotation = boardRotation(bas);
  const choix = moves.length > 1;

  return (
    <div className="pl-partie" data-choix={choix ? 'oui' : 'non'} style={{ ['--camp' as string]: camp.color, ['--camp-encre' as string]: camp.ink }}>
      <header className="pl-entete">
        <button type="button" className="pl-bouton-carre" onClick={() => tiroir.ouvrir('boite')} aria-label="La boîte : joueurs, règles, réglages, quitter">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9l9-5 9 5v10l-9 2-9-2zM3 9l9 3 9-3M12 12v9" />
          </svg>
        </button>
        {joignable ? (
          <p className="pl-carnet" aria-label="Le carnet de la partie">
            {lignes[0]?.texte}
          </p>
        ) : (
          <p className="pl-coupure" role="status">
            Connexion perdue, on réessaie…
          </p>
        )}
        <BoutonSon />
      </header>

      <div className="pl-plateau table-plateau">
        <Board
          game={game}
          pawns={pawns}
          moves={moves}
          beat={beat}
          awaiting={mine}
          onPick={(pawn) => void jouer(pawn)}
          turnSeat={playing ? told.current : null}
          aim={moves.some((candidate) => candidate.pawn === aim) ? aim : null}
          onAimChange={setAim}
          plat
          bas={bas}
        />
        {Array.from({ length: game.playerCount }, (_, seat) => {
          const quadrant = game.quadrants[seat] ?? seat;
          const coin = tourner(stableCenterXY(quadrant), rotation);
          const player = room.players.find((candidate) => candidate.seat === seat);
          const rentres = (pawns[seat] ?? []).filter((position) => position === HOME).length;
          const absent = player?.connected === false || player?.standIn === true;
          return (
            <p
              key={seat}
              className="pl-nom"
              data-tour={playing && told.current === seat ? 'oui' : 'non'}
              style={{ left: `${String(coin.x)}%`, top: `${String(coin.y - CELL * 2.62)}%`, ['--camp' as string]: campOf(quadrant).onPaper }}
            >
              <span>{player?.name ?? 'Place libre'}</span>
              {absent && <em>absent</em>}
              {rentres > 0 && (
                <b aria-label={`${String(rentres)} au centre`}>
                  ★{rentres}
                </b>
              )}
            </p>
          );
        })}
        {moves.length > 1 && (
          <SurfaceDuDoigt moves={moves} quadrant={game.quadrants[game.seat] ?? 0} rotation={rotation} onViser={setAim} onJouer={(pawn) => void jouer(pawn)} />
        )}
      </div>

      <ol className="pl-carnet-ouvert" aria-hidden="true">
        {lignes.slice(1, 5).map((ligne) => (
          <li key={ligne.id}>{ligne.texte}</li>
        ))}
      </ol>

      <section className="pl-couvercle" aria-label="Le couvercle de la boîte">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.h2
            key={`${String(told.current)}-${String(playing)}`}
            className="pl-tour"
            role="status"
            initial={{ x: 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            {!playing ? 'Partie terminée' : mine ? (local ? `À toi, ${nom} !` : 'À vous !') : `Au tour de ${nom}`}
          </motion.h2>
        </AnimatePresence>
        <span className="pl-minuterie">
          {playing && !local && (
            <TimerBar
              deadline={room.turnDeadline}
              waiting={waiting}
              offset={clockOffset}
              totalMs={room.turnDurationMs}
              accent="var(--encre)"
              label={mine ? 'Temps restant pour jouer' : `Temps restant pour ${nom}`}
              height={5}
            />
          )}
        </span>
        <div className="pl-de">
          <Couvercle depuis={1} />
        </div>
        <div className="pl-geste">
          {choix ? (
            <Choix moves={moves} room={room} quadrants={game.quadrants} aim={aim} onViser={setAim} onJouer={(pawn) => void jouer(pawn)} />
          ) : (
            <Cornet
              pret={pret}
              titre={mine && told.phase === 'await-roll' ? 'Lancer le dé' : mine && !syncing ? 'Il y va tout seul' : mine ? 'On regarde…' : 'Le cornet attend'}
              detail={
                !joignable
                  ? 'votre place vous est gardée'
                  : standIn
                    ? 'un robot tient votre place'
                    : mine && told.phase === 'await-roll'
                      ? 'touchez, ou secouez'
                      : mine && beat !== null && EVENEMENTS_DE_CHEVAL.has(beat.event.type)
                        ? 'le cheval avance'
                        : mine
                          ? 'un seul coup possible'
                          : 'à secouer en attendant'
              }
              onLancer={() => void lancer()}
            />
          )}
        </div>
      </section>

      <FetePoche />

      <AnimatePresence>
        {shown?.status === 'finished' && <GameOver key="fin" game={game} room={room} isHost={local || (me?.isHost ?? false)} local={local} />}
      </AnimatePresence>

      {tiroir.ouvert === 'boite' && (
        <Feuille titre="La boîte" onFermer={() => tiroir.fermer()}>
          <Boite room={room} lignes={lignes.map((ligne) => ligne.texte)} local={local} onQuitter={() => tiroir.fermer(() => void leaveTable())} />
        </Feuille>
      )}
    </div>
  );
}

/** Tout le plateau écoute : le doigt désigne le cheval le plus proche, le lâcher le joue. */
function SurfaceDuDoigt({
  moves,
  quadrant,
  rotation,
  onViser,
  onJouer,
}: {
  moves: readonly LegalMove[];
  quadrant: number;
  rotation: number;
  onViser: (pawn: number | null) => void;
  onJouer: (pawn: number) => void;
}) {
  const vise = useRef<number | null>(null);
  const pose = useRef(false);
  const viser = (event: PointerEvent) => {
    const r = event.currentTarget.getBoundingClientRect();
    const doigt = { x: ((event.clientX - r.left) / r.width) * 100, y: ((event.clientY - r.top) / r.height) * 100 };
    const pawn = chevalVise(moves, quadrant, rotation, doigt);
    if (pawn === vise.current) return;
    vise.current = pawn;
    onViser(pawn);
    if (pawn !== null) vibrer(8);
  };
  const oublier = () => {
    pose.current = false;
    vise.current = null;
    onViser(null);
  };
  return (
    <div
      className="pl-doigt"
      aria-hidden="true"
      onPointerDown={(event) => {
        if (!event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pose.current = true;
        viser(event);
      }}
      onPointerMove={(event) => pose.current && viser(event)}
      onPointerUp={() => {
        const pawn = vise.current;
        const tenait = pose.current;
        oublier();
        if (tenait && pawn !== null) {
          vibrer(16);
          onJouer(pawn);
        }
      }}
      onPointerCancel={oublier}
    />
  );
}

/** Les coups, en gros, sous le pouce : poser le doigt montre le trajet, le lever joue. */
function Choix({
  moves,
  room,
  quadrants,
  aim,
  onViser,
  onJouer,
}: {
  moves: readonly LegalMove[];
  room: RoomView;
  quadrants: readonly number[];
  aim: number | null;
  onViser: (pawn: number | null) => void;
  onJouer: (pawn: number) => void;
}) {
  const depuis = useRef(performance.now());
  return (
    <div className="pl-choix" data-serre={moves.length > 2 ? 'oui' : 'non'} role="group" aria-label="Quel cheval avance ?">
      {moves.map((move) => {
        const prise = move.captures === null ? null : quadrants[move.captures.seat];
        const victime = prise === undefined || prise === null ? undefined : CHEVAUX[prise];
        return (
          <button
            key={move.pawn}
            type="button"
            className="pl-coup"
            data-vise={aim === move.pawn ? 'oui' : 'non'}
            data-prise={move.captures === null ? 'non' : 'oui'}
            onPointerDown={() => onViser(move.pawn)}
            onPointerCancel={() => onViser(null)}
            onPointerLeave={() => onViser(null)}
            onClick={() => {
              if (performance.now() - depuis.current < GARDE_MS) return;
              vibrer(16);
              onJouer(move.pawn);
            }}
          >
            <i className="pl-coup-numero">{move.pawn + 1}</i>
            <span>{effet(move, room)}</span>
            {victime !== undefined && <img src={victime.src} alt="" />}
          </button>
        );
      })}
    </div>
  );
}

/** Ce que le coup fait, pas la case où il mène : c'est là-dessus qu'on choisit. */
export function effet(move: LegalMove, room: RoomView): string {
  if (move.captures !== null) return `Mange ${nameAtSeat(room, move.captures.seat)}`;
  if (move.to === HOME) return 'Au centre !';
  if (move.kind === 'out') return 'Sort de l’écurie';
  if (move.bounced) return 'Rebondit';
  if (isOnLadder(move.to)) return isOnLadder(move.from) ? 'Monte l’escalier' : 'Entre à l’abri';
  return `Avance de ${String(move.path.length)}`;
}

/** Le téléphone tressaille avec la table : un dé posé, une prise, une arrivée, un tour qui vient. */
function useTressaillements(): void {
  const pose = useStore((state) => (state.roll?.settled === true ? state.roll.id : null));
  const beat = useStore((state) => state.beat);
  const aMoi = useStore((state) => state.game !== null && !state.syncing && state.game.status === 'playing' && state.game.current === state.game.seat);
  useEffect(() => {
    if (pose !== null) vibrer(12);
  }, [pose]);
  useEffect(() => {
    if (beat?.event.type === 'pawn-captured') vibrer([30, 50, 60]);
    if (beat?.event.type === 'pawn-home') vibrer([20, 40, 20, 40, 40]);
  }, [beat]);
  useEffect(() => {
    if (aMoi) vibrer(22);
  }, [aMoi]);
}

/** La fête est dessinée pour une scène de 1080 : on la ramène à la taille de l'écran. */
function FetePoche() {
  const [cadre, setCadre] = useState({ k: 1, w: 1080, h: 1920 });
  const mesurer = useCallback(() => {
    const k = Math.min(innerWidth / 1080, innerHeight / 1080);
    setCadre({ k, w: innerWidth / k, h: innerHeight / k });
  }, []);
  useEffect(() => {
    mesurer();
    window.addEventListener('resize', mesurer);
    return () => window.removeEventListener('resize', mesurer);
  }, [mesurer]);
  return (
    <div className="pl-fete" style={{ width: cadre.w, height: cadre.h, transform: `scale(${String(cadre.k)})` }}>
      <Fete />
    </div>
  );
}

function Boite({ room, lignes, local, onQuitter }: { room: RoomView; lignes: readonly string[]; local: boolean; onQuitter: () => void }) {
  const game = useStore((state) => state.game);
  const pawns = useStore((state) => state.pawns);
  const roll = useStore((state) => state.roll);
  const [sur, setSur] = useState(false);
  const actives = OPTION_COPY.filter((copy) => room.options[copy.id]);
  return (
    <>
      <ul className="pl-tablee">
        {room.players.map((player) => {
          const camp = campAtSeat(game, player.seat);
          const rangs = pawns[player.seat] ?? [];
          return (
            <li key={player.id}>
              <img src={CHEVAUX[camp.quadrant]?.src} alt="" />
              <span className="pl-tablee-nom">
                {player.name}
                <small>
                  {camp.label}
                  {player.isBot ? ', robot' : player.standIn ? ', remplacé' : player.connected ? '' : ', absent'}
                </small>
              </span>
              <span className="pl-tablee-compte">
                {rangs.filter((p) => p === HOME).length} sur {rangs.length} au centre
              </span>
              {roll?.settled === true && roll.seat === player.seat && <DieFace value={roll.value} camp={camp} size={26} />}
            </li>
          );
        })}
      </ul>
      <details className="pl-repli">
        <summary>Le carnet</summary>
        <ol>
          {lignes.map((ligne, rang) => (
            <li key={rang}>{ligne}</li>
          ))}
        </ol>
      </details>
      <details className="pl-repli">
        <summary>Les règles de cette partie</summary>
        <ul>
          {actives.length === 0 && <li>Aucune variante.</li>}
          {actives.map((copy) => (
            <li key={copy.id}>
              <b>{copy.label}.</b> {copy.hint}
            </li>
          ))}
        </ul>
      </details>
      <div className="pl-reglages">
        <AmbianceToggle />
        <ChoixRendu />
        {!local && (
          <span className="pl-code-petit">
            Table <b>{room.code}</b>
          </span>
        )}
      </div>
      <button type="button" className="pl-quitter" data-sur={sur ? 'oui' : 'non'} onClick={() => (sur ? onQuitter() : setSur(true))}>
        {sur ? (local ? 'Oui, quitter (la partie vous attendra)' : 'Oui, laisser ma place à un robot') : 'Quitter la partie'}
      </button>
    </>
  );
}
