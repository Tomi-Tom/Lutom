/**
 * Ce qui se pose par-dessus la table : fin de partie, table en attente, siège
 * absent.
 *
 * Rien ici ne double ce que fait déjà `App` — ni les notices, ni le lien de
 * retour au hub. Les panneaux restent sous `z-100` pour que ce lien, les
 * annonces et le bandeau de déconnexion passent toujours devant.
 *
 * Depuis la tâche 3.6, la fin de partie est la seule exception : elle porte
 * son propre lien de retour, parce que `<EcranFin>` du cadre commun le range
 * avec REJOUER et PARTAGER, dans cet ordre, dans les onze jeux. `App` a donc
 * retiré le sien au même moment.
 */

import { motion } from 'motion/react';
import type { ReactNode } from 'react';

import type { GameView, RoomView } from '@lutom/engine';
import { EcranFin } from '@tombp/arcade';

import { FORMULES } from '../anim/formules.js';
import { campOf, SPRING } from '../anim/tokens.js';
import { leaveTable, rematch, revancheCourte } from '../lib/actions.js';

/** La formule qui se finit en dix minutes, celle de la revanche courte. */
const COURTE = FORMULES.find((formule) => formule.id === 'courte');

/** Tableau final : qui gagne, dans quel ordre, et comment repartir. */
export function GameOver({
  game,
  room,
  isHost,
}: {
  game: GameView;
  room: RoomView;
  isHost: boolean;
}) {
  const nameOf = (seat: number): string =>
    room.players.find((player) => player.seat === seat)?.name ?? `Siège ${String(seat + 1)}`;
  const campAt = (seat: number) => campOf(game.quadrants[seat] ?? seat);

  // Le classement du moteur d'abord ; les sièges qui n'y figurent pas ferment
  // la marche, car une partie peut s'arrêter au premier cheval rentré (R137).
  const ranked = [
    ...game.order,
    ...Array.from({ length: game.playerCount }, (_, seat) => seat).filter(
      (seat) => !game.order.includes(seat),
    ),
  ];
  const winner = game.winner;
  const iWon = winner === game.seat;
  const myRank = ranked.indexOf(game.seat);

  // Le chiffre qui résume la partie, pour qui la lit : sa place. Le gabarit
  // le met en gros, et c'est aussi ce que le bouton PARTAGER emporte.
  const place = myRank === 0 ? '1er' : `${String(myRank + 1)}e`;

  return (
    <Backdrop>
      {/* `[&_.arcade-fin]:min-h-0` : le gabarit se donne `min-height: 100dvh`
          parce qu'il est fait pour occuper l'écran ; ici il est posé dans un
          panneau, sur le plateau resté visible derrière, et cette hauteur
          repousserait les actions sous le pli. Le voile donne déjà la
          pleine page. */}
      <motion.div
        initial={{ y: 30, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={SPRING.panel}
        className="paper relative w-[min(34rem,94vw)] overflow-hidden rounded-[28px] p-2 [&_.arcade-fin]:min-h-0"
      >
        <Fanfare quadrant={game.quadrants[winner ?? 0] ?? 0} />

        {/* Le cadre est commun, l'intérieur est libre : `EcranFin` tient le
            verdict, le chiffre, les trois lignes et les trois actions dans
            l'ordre de la collection (REJOUER · L'ARCADE · PARTAGER) ; le
            podium reste le contenu propre de Lutom, à autant de lignes qu'il
            y a de joueurs — jamais réduit aux trois lignes du gabarit. */}
        <EcranFin
          id="TBP-003"
          className="lutom-fin relative"
          verdict={winner === null ? 'PARTIE TERMINÉE' : iWon ? 'GAGNÉ' : 'PERDU'}
          chiffre={place}
          lignes={[
            winner === null ? 'Aucun vainqueur' : `${nameOf(winner)} gagne`,
            `${String(game.playerCount)} joueurs`,
            `${String(game.pawnsPerPlayer)} chevaux chacun`,
          ]}
          surRejouer={isHost ? () => void rematch() : undefined}
          actions={[
            // Les actions du jeu viennent après les trois du cadre commun, et
            // seul l'hôte peut relancer : proposer le bouton aux autres serait
            // promettre un geste que le serveur refuse.
            ...(isHost && COURTE !== undefined
              ? [
                  {
                    libelle: 'REVANCHE COURTE',
                    surClic: () => void revancheCourte(COURTE.options),
                  },
                ]
              : []),
            { libelle: 'QUITTER LA TABLE', surClic: () => void leaveTable() },
          ]}
        >
          <ol className="flex flex-col gap-1.5" aria-label="Classement">
            {ranked.map((seat, rank) => {
              const camp = campAt(seat);
              return (
                <motion.li
                  key={seat}
                  initial={{ x: -18, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ ...SPRING.badge, delay: 0.06 * rank }}
                  className="flex items-center gap-3 rounded-2xl px-3 py-2"
                  style={{
                    background: rank === 0 ? 'rgb(232 178 58 / 0.22)' : 'rgb(16 24 31 / 0.06)',
                    boxShadow:
                      seat === game.seat
                        ? `inset 0 0 0 2px ${camp.color}`
                        : 'inset 0 0 0 1px var(--line-paper)',
                  }}
                >
                  <span
                    className="tnum w-5 text-center text-sm font-bold"
                    style={{ color: 'var(--paper-mid)' }}
                  >
                    {rank + 1}
                  </span>
                  <span
                    className="lacquer size-6 shrink-0"
                    style={{
                      background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})`,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{nameOf(seat)}</span>
                  <span className="text-[11px] font-bold" style={{ color: camp.onTole }}>
                    {camp.label}
                  </span>
                </motion.li>
              );
            })}
          </ol>

          {!isHost && (
            <p className="mt-3 text-center text-sm font-semibold" style={{ color: 'var(--paper-mid)' }}>
              L’hôte peut ramener la table au salon pour une revanche.
            </p>
          )}
        </EcranFin>
      </motion.div>
    </Backdrop>
  );
}

/**
 * L'éclat du vainqueur : une couronne de pions laqués qui s'ouvre derrière le
 * panneau. Sans elle, gagner ressemble à recevoir un reçu.
 */
function Fanfare({ quadrant }: { quadrant: number }) {
  const camp = campOf(quadrant);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {Array.from({ length: 14 }, (_, index) => {
        const angle = (index / 14) * Math.PI * 2;
        return (
          <motion.span
            key={index}
            className="lacquer absolute top-8 left-1/2 size-3"
            style={{
              background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})`,
            }}
            initial={{ x: 0, y: 0, scale: 0, opacity: 0.9 }}
            animate={{
              x: Math.cos(angle) * 150,
              y: Math.sin(angle) * 150 + 60,
              scale: 1,
              opacity: 0,
            }}
            transition={{ duration: 1.5, delay: 0.05 * index, ease: 'easeOut' }}
          />
        );
      })}
    </div>
  );
}

/**
 * Table en attente : quelqu'un a perdu la connexion.
 *
 * Le serveur ne suspend rien : il confie la place à un robot au bout d'un
 * moment. Le dire évite de croire que la table est gelée, ou qu'un adversaire
 * joue au ralenti par malice.
 */
export function TablePaused({ room }: { room: RoomView }) {
  const missing = room.players.filter(
    (player) => !player.isBot && (!player.connected || player.standIn),
  );
  if (missing.length === 0) return null;

  const names = missing.map((player) => player.name).join(', ');
  const replaced = missing.some((player) => player.standIn);
  const plural = missing.length > 1;

  return (
    <motion.div
      initial={{ y: -12, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={SPRING.badge}
      className="flex items-center justify-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold"
      style={{ background: 'rgb(224 80 63 / 0.16)', color: 'var(--ink-mid)' }}
      role="status"
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: 'var(--danger)' }} />
      {/* L'accord suit le nombre d'absents : à deux, « a perdu » et « son
          retour » deviennent faux. */}
      {replaced
        ? `${names} ${plural ? '— des robots jouent en attendant leur retour' : '— un robot joue en attendant son retour'}`
        : `${names} ${plural ? 'ont perdu la connexion — la table les attend' : 'a perdu la connexion — la table l’attend'}`}
    </motion.div>
  );
}

/** Table en cours, mais on n'y a pas de place : on ne montre rien du jeu. */
export function NotSeated({ room }: { room: RoomView }) {
  return (
    <div className="turf grid h-full min-h-full place-items-center p-6 text-center">
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={SPRING.panel}
        className="panel flex w-[min(24rem,92vw)] flex-col gap-3 rounded-[26px] p-6"
      >
        <h2 className="text-xl font-bold">La partie a commencé sans vous</h2>
        <p className="text-sm" style={{ color: 'var(--ink-mid)' }}>
          La table {room.code} est complète ou déjà lancée. Vous pourrez la rejoindre si une place
          se libère à la revanche.
        </p>
        <button
          type="button"
          onClick={() => void leaveTable()}
          className="laiton rounded-2xl px-4 py-3 text-sm font-bold"
        >
          Revenir à l’accueil
        </button>
      </motion.div>
    </div>
  );
}

function Backdrop({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      // Sous le lien de retour au hub (z-100) et sous les annonces (z-110) :
      // l'échelle est fixée par `App`, on s'y range.
      // `overflow-y-auto` : la table est en `overflow-hidden` et ne défile pas.
      // Un panneau de fin plus haut que l'écran — quatre joueurs sur un
      // téléphone couché — s'y retrouvait coupé, bouton « Revanche » compris.
      className="absolute inset-0 z-70 grid place-items-center overflow-y-auto px-4 pt-4 pb-20"
      style={{ background: 'rgb(12 6 2 / 0.68)', backdropFilter: 'blur(6px)' }}
      role="dialog"
      aria-modal="true"
    >
      {children}
    </motion.div>
  );
}
