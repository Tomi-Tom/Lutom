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
  ANNOUNCEMENT_MS,
  AUTO_MOVE_MS,
  AUTO_ROLL_MS,
  NOTICE_MS,
  prefersReducedMotion,
  REDUCED_TEMPO,
  SPRING,
} from './anim/tokens.js';
import { sonsDuBattement } from './audio/declencheurs.js';
import { brancherTableLocale, fermerIci, reprendreIci, tableLocale } from './local/index.js';
import { partieGardee } from './local/memoire.js';
import { Poche } from './poche/Poche.js';
import { usePoche } from './poche/telephone.js';
import { Grenier } from './grenier/Grenier.js';
import { joinTable, move, roll } from './lib/actions.js';
import { loadName, loadToken } from './lib/identity.js';
import { createSyncQueue } from './lib/queue.js';
import { useRoute } from './lib/router.js';
import { campAtSeat, selectMe, useStore, type Announcement, type Notice } from './lib/store.js';
import { socket } from './lib/socket.js';
import { Home } from './screens/Home.js';
import { Lobby } from './screens/Lobby.js';
import { Table } from './screens/Table.js';

export function App() {
  const route = useRoute();
  const room = useStore((state) => state.room);
  const connected = useStore((state) => state.connected);
  const local = useStore((state) => state.local);
  const poche = usePoche();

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

  // Un seul téléphone : même file, mais c'est l'appareil qui tient la table.
  // L'adresse `#/ici` la retrouve après un rechargement, la quitter la ferme.
  useEffect(() => {
    brancherTableLocale(queue);
  }, [queue]);
  const ici = route.name === 'ici';
  useEffect(() => {
    if (ici && !tableLocale.enCours) {
      const gardee = partieGardee();
      if (gardee !== null) reprendreIci(gardee);
    } else if (!ici && tableLocale.enCours) fermerIci();
  }, [ici]);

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

  const screen =
    room === null ? (
      <Home initialCode={code} />
    ) : room.status === 'lobby' ? (
      <Lobby room={room} />
    ) : (
      <Table room={room} />
    );

  const ecran = room === null ? 'accueil' : room.status === 'lobby' ? 'salon' : 'table';

  return (
    <div className="relative h-full">
      {/* La seconde moitié du geste du hub : le rack s'y écrase en un point,
          le jeu rouvre ce point en plein écran. Même durée, même courbe — le
          rideau les porte lui-même (320 ms) et se démonte tout seul. À
          l'arrivée directe, sans passer par le hub, il ne coûte qu'un
          fondu de trois dixièmes. */}
      <Rideau sens="ouverture" />
      {/* Une seule pièce pour les trois écrans : le grenier ne se démonte pas
          quand on passe de l'accueil au salon puis à la table, le plateau
          reste où il est et la lumière ne se repeint pas. */}
      {poche || ici ? <Poche /> : <Grenier ecran={ecran}>{screen}</Grenier>}
      {/* Le moteur 3D pèse 540 Kio : il ne doit pas se construire tant
          qu'aucune table n'est rejointe, sinon un joueur qui tape son pseudo
          l'a déjà téléchargé et a déjà ouvert un contexte WebGL
          (docs/refonte/audits/lutom.md, P1, axe A). Monter dès `room !==
          null` — salon compris — donne au moteur toute la durée du salon pour
          se construire avant le premier jet, ce que le commentaire de
          `DiceStage` visait déjà, juste au mauvais endroit. */}
      {/* Le dé vit désormais dans le couvercle de la boîte, à côté du
          plateau (`grenier/Couvercle.tsx`) : plus de moteur 3D à charger. */}

      {/*
        Annonces et avis tombent du haut, ensemble.
        Les avis vivaient en bas de l'écran, là où se trouvent désormais le
        bouton « Lancer le dé » et le choix des chevaux : un avis posé là
        recouvrait précisément le geste qu'il commentait. Le haut ne porte que
        des étiquettes de sièges, déjà lues.
      */}
      <div className="avis pointer-events-none fixed inset-x-0 top-4 z-110 flex flex-col items-center gap-2 px-4">
        {/* Les annonces de la partie s'écrivent dans le carnet, à côté du
            plateau : ici, elles couvraient le siège d'en face. Elles restent
            pour qui joue sans voir l'écran (lecteur d'écran), hors de la vue. */}
        <div className="sr-only">
          <Announcements />
        </div>
        <Notices />
      </div>

      {/* Une partie finie doit pouvoir se quitter sans passer par la barre
          d'adresse. Ce retour vivait ici ; il vit désormais dans `<EcranFin>`
          de la fin de partie, qui le range avec REJOUER et PARTAGER dans
          l'ordre commun aux onze jeux (tâche 3.6). Le redoubler ici poserait
          deux sorties à quatre centimètres l'une de l'autre. */}

      <AnimatePresence>
        {/* Au téléphone, la coupure se dit dans l'en-tête : ce bandeau le couvrirait. */}
        {!connected && !poche && !local && !ici && (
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
  const local = useStore((state) => state.local);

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
    // Autour d'un seul téléphone, on se le passe : le dé attend qu'on le lance.
    if (!active || local || phase !== 'await-roll') return;
    const timer = setTimeout(() => void roll(), AUTO_ROLL_MS);
    return () => clearTimeout(timer);
  }, [active, local, phase, movesKey]);

  useEffect(() => {
    // `syncing` retombe à la fin de l'animation du dé : le délai part de là,
    // et le joueur voit donc la face avant que son cheval ne s'élance.
    if (!active || phase !== 'await-move' || onlyMove === undefined) return;
    const pawn = onlyMove.pawn;
    const timer = setTimeout(() => void move(pawn), AUTO_MOVE_MS);
    return () => clearTimeout(timer);
  }, [active, phase, onlyMove]);
}

function Notices() {
  const notices = useStore((state) => state.notices);
  const dismiss = useStore((state) => state.dismissNotice);
  return (
    <div className="flex flex-col items-center gap-2">
      <AnimatePresence initial={false}>
        {notices.map((notice) => (
          <NoticeCard key={notice.id} notice={notice} onDone={() => dismiss(notice.id)} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function NoticeCard({ notice, onDone }: { notice: Notice; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <motion.div
      layout
      initial={{ y: -16, opacity: 0, scale: 0.96 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: -8, opacity: 0, scale: 0.96 }}
      transition={SPRING.badge}
      className={`avis-papier pointer-events-auto${notice.tone === 'error' ? ' avis-erreur' : ''}`}
      role="status"
    >
      {notice.message}
    </motion.div>
  );
}

function Announcements() {
  const announcements = useStore((state) => state.announcements);
  const dismiss = useStore((state) => state.dismissAnnouncement);
  return (
    <div className="flex flex-col items-center gap-2">
      <AnimatePresence initial={false}>
        {announcements.map((announcement) => (
          <AnnouncementCard
            key={announcement.id}
            announcement={announcement}
            onDone={() => dismiss(announcement.id)}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

function AnnouncementCard({
  announcement,
  onDone,
}: {
  announcement: Announcement;
  onDone: () => void;
}) {
  const game = useStore((state) => state.game);
  useEffect(() => {
    const timer = setTimeout(onDone, ANNOUNCEMENT_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  const camp = announcement.seat === null ? null : campAtSeat(game, announcement.seat);
  const accent =
    announcement.tone === 'bad'
      ? 'var(--danger)'
      : announcement.tone === 'good'
        ? 'var(--good)'
        : 'var(--laiton)';

  return (
    <motion.div
      layout
      initial={{ y: -18, opacity: 0, scale: 0.94 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: -12, opacity: 0, scale: 0.94 }}
      transition={SPRING.badge}
      className="flex items-center gap-3 rounded-2xl px-4 py-2.5"
      style={{
        background: 'var(--color-ardoise-800)',
        boxShadow: `var(--lift-3), inset 0 0 0 1px ${camp?.color ?? accent}`,
      }}
      role="status"
    >
      {camp !== null && (
        <span
          className="lacquer size-4 shrink-0"
          style={{ background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})` }}
        />
      )}
      <span className="text-sm font-bold" style={{ color: accent }}>
        {announcement.text}
      </span>
      {announcement.detail !== null && (
        <span className="text-xs" style={{ color: 'var(--ink-lo)' }}>
          {announcement.detail}
        </span>
      )}
    </motion.div>
  );
}
