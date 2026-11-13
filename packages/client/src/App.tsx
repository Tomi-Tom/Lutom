/**
 * Racine du client : branchement du socket, choix de l'écran, tempo de la table.
 *
 * Le rythme du jeu vit ici plutôt que dans la table, et c'est délibéré. Le
 * raccourci clavier, la relance automatique et le coup joué tout seul quand il
 * n'y en a qu'un sont des règles de *fluidité* : elles doivent s'appliquer
 * quelle que soit la façon dont l'écran de jeu est dessiné, et rester vraies si
 * ce dernier change entièrement.
 */

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

import { dedupeEquivalentMoves, type NoticePayload, type SyncPayload } from '@lutom/engine';
import { Rideau } from '@tombp/arcade';

import {
  AUTO_MOVE_MS,
  AUTO_ROLL_MS,
  prefersReducedMotion,
  REDUCED_TEMPO,
  SPRING,
} from './anim/tokens.js';
import { sonsDuBattement } from './audio/declencheurs.js';
import { DiceStage } from './dice/DiceStage.js';
import { joinTable, move, roll } from './lib/actions.js';
import { loadName, loadToken } from './lib/identity.js';
import { createSyncQueue } from './lib/queue.js';
import { useRoute } from './lib/router.js';
import { Announcements, Notices } from './components/Annonces.js';
import { qualite } from './lib/qualite/index.js';
import { selectMe, useStore } from './lib/store.js';
import { socket } from './lib/socket.js';
import { Home } from './screens/Home.js';
import { Lobby } from './screens/Lobby.js';
import { Table } from './screens/Table.js';

export function App() {
  const route = useRoute();
  const room = useStore((state) => state.room);
  const connected = useStore((state) => state.connected);

  // Une seule file pour toute la vie de l'application : elle porte l'horloge
  // des animations, la recréer remettrait le plateau au présent d'un coup.
  const queue = useMemo(() => {
    const store = useStore.getState();
    return createSyncQueue(
      {
        applyState: store.applyState,
        // L'image et le son du même battement partent ensemble : jamais à la
        // réception réseau, toujours quand la file joue l'étape.
        playBeat: (beat) => {
          store.playBeat(beat);
          sonsDuBattement(beat);
        },
        setSyncing: store.setSyncing,
      },
      { tempo: prefersReducedMotion() ? REDUCED_TEMPO : 1 },
    );
  }, []);

  // Chaque reconnexion ouvre un socket neuf, que le serveur ne rattache à
  // personne : il faut se réinscrire à la table, sinon on reste connecté sans
  // plus rien recevoir. `epoch` déclenche cette reprise.
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const store = useStore.getState();
    const onSync = (payload: SyncPayload) => queue.push(payload);
    const onNotice = ({ message, tone }: NoticePayload) => store.pushNotice(message, tone);
    const onConnect = () => {
      store.setConnected(true);
      setEpoch((value) => value + 1);
    };
    const onDisconnect = () => store.setConnected(false);

    socket.on('sync', onSync);
    socket.on('notice', onNotice);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    store.setConnected(socket.connected);
    return () => {
      socket.off('sync', onSync);
      socket.off('notice', onNotice);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [queue]);

  // Reprise automatique, au chargement comme après une coupure : on ne rejoint
  // tout seul que si l'on a déjà une place à cette table et un pseudo connu.
  const code = route.name === 'table' ? route.code : '';
  useEffect(() => {
    if (!connected || code === '') return;
    const name = loadName();
    if (name === '' || loadToken(code) === undefined) return;
    void joinTable(code, name);
  }, [connected, code, epoch]);

  useAutoPace();

  // Le palier de rendu se règle tout seul : estimation, sonde de démarrage,
  // puis surveillance. Il ne change qu'à table calme (aucun battement en cours).
  useEffect(() => {
    const q = qualite({ estCalme: () => !useStore.getState().syncing });
    q.demarrer();
    return () => q.arreter();
  }, []);

  const screen =
    room === null ? (
      <Home initialCode={code} />
    ) : room.status === 'lobby' ? (
      <Lobby room={room} />
    ) : (
      <Table room={room} />
    );

  return (
    <div className="relative h-full">
      {/* La seconde moitié du geste du hub : le rack s'y écrase en un point,
          le jeu rouvre ce point en plein écran. Même durée, même courbe — le
          rideau les porte lui-même (320 ms) et se démonte tout seul. À
          l'arrivée directe, sans passer par le hub, il ne coûte qu'un
          fondu de trois dixièmes. */}
      <Rideau sens="ouverture" />
      {screen}
      {/* Le moteur 3D pèse 540 Kio : il ne doit pas se construire tant
          qu'aucune table n'est rejointe, sinon un joueur qui tape son pseudo
          l'a déjà téléchargé et a déjà ouvert un contexte WebGL
          (docs/refonte/audits/lutom.md, P1, axe A). Monter dès `room !==
          null` — salon compris — donne au moteur toute la durée du salon pour
          se construire avant le premier jet, ce que le commentaire de
          `DiceStage` visait déjà, juste au mauvais endroit. */}
      {room !== null && <DiceStage />}

      {/*
        Annonces et avis tombent du haut, ensemble.
        Les avis vivaient en bas de l'écran, là où se trouvent désormais le
        bouton « Lancer le dé » et le choix des chevaux : un avis posé là
        recouvrait précisément le geste qu'il commentait. Le haut ne porte que
        des étiquettes de sièges, déjà lues.
      */}
      {/* À la table, annonces et avis ont leur place réservée (`AnnouncementSlot`
          dans `Table`) : posés en haut de l'écran, ils couvraient le siège
          d'en face — à deux joueurs, le seul adversaire — et le bouton du son.
          Hors table, ils tombent du haut comme avant. */}
      {(room === null || room.status === 'lobby') && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-110 flex flex-col items-center gap-2 px-4">
          <Announcements />
          <Notices />
        </div>
      )}

      {/* Une partie finie doit pouvoir se quitter sans passer par la barre
          d'adresse. Ce retour vivait ici ; il vit désormais dans `<EcranFin>`
          de la fin de partie, qui le range avec REJOUER et PARTAGER dans
          l'ordre commun aux onze jeux (tâche 3.6). Le redoubler ici poserait
          deux sorties à quatre centimètres l'une de l'autre. */}

      <AnimatePresence>
        {!connected && (
          <motion.div
            initial={{ y: -30 }}
            animate={{ y: 0 }}
            exit={{ y: -30 }}
            transition={SPRING.panel}
            className="fixed inset-x-0 top-0 z-120 py-1.5 text-center text-xs font-bold"
            style={{ background: 'var(--danger)', color: '#fff' }}
          >
            Connexion perdue — tentative de reconnexion…
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Tempo de la table : espace, relance automatique, coup unique joué tout seul.
 *
 * Rien ici ne décide d'un coup à la place du joueur au-delà du strict
 * nécessaire : on ne joue automatiquement que lorsqu'il n'existe qu'un seul
 * coup légal, c'est-à-dire lorsqu'il n'y avait rien à décider.
 */
function useAutoPace(): void {
  const game = useStore((state) => state.game);
  const room = useStore((state) => state.room);
  const playerId = useStore((state) => state.playerId);
  const syncing = useStore((state) => state.syncing);

  const me = selectMe({ room, playerId });
  // Un joueur remplacé par un robot n'agit plus : le serveur joue déjà pour lui.
  const mine =
    game !== null &&
    game.status === 'playing' &&
    game.current === game.seat &&
    me !== undefined &&
    !me.standIn;
  const phase = game?.phase ?? null;
  const moves = dedupeEquivalentMoves(game?.legalMoves ?? []);
  const onlyMove = moves.length === 1 ? moves[0] : undefined;
  // Signature des coups offerts : elle change à chaque nouveau dé, ce qui
  // réarme les minuteries sans les réarmer à chaque rendu.
  const movesKey = moves.map((candidate) => candidate.pawn).join(',');

  const active = mine && !syncing;

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target;
      // Une barre d'espace tapée dans un champ reste une barre d'espace.
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      if (phase === 'await-roll') void roll();
      else if (onlyMove !== undefined) void move(onlyMove.pawn);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, phase, onlyMove]);

  useEffect(() => {
    if (!active || phase !== 'await-roll') return;
    const timer = setTimeout(() => void roll(), AUTO_ROLL_MS);
    return () => clearTimeout(timer);
  }, [active, phase, movesKey]);

  useEffect(() => {
    // `syncing` retombe à la fin de l'animation du dé : le délai part de là,
    // et le joueur voit donc la face avant que son cheval ne s'élance.
    if (!active || phase !== 'await-move' || onlyMove === undefined) return;
    const pawn = onlyMove.pawn;
    const timer = setTimeout(() => void move(pawn), AUTO_MOVE_MS);
    return () => clearTimeout(timer);
  }, [active, phase, onlyMove]);
}
