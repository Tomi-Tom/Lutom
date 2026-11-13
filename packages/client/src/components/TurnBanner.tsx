/**
 * Qui joue, avec quel dé, et ce qu'on attend de lui.
 *
 * Le plateau montre déjà les coups possibles, mais il est grand et le regard
 * s'y perd : le bandeau met la réponse là où l'oeil revient, juste au-dessus du
 * bouton. Il ne lit jamais `game.die` — ce serait montrer la face avant que le
 * dé ne se soit posé — mais `roll`, la valeur mise en scène par la file.
 */

import { AnimatePresence, motion } from 'motion/react';

import type { GameView, RoomView } from '@lutom/engine';

import { SPRING, type Camp } from '../anim/tokens.js';
import type { RollView } from '../lib/store.js';
import { TimerBar } from './TimerBar.js';

export interface TurnBannerProps {
  game: GameView;
  room: RoomView;
  camp: Camp;
  /** Nom du joueur dont c'est le tour. */
  name: string;
  /** Dernier lancer mis en scène, `null` avant le premier. */
  roll: RollView | null;
  /** Vrai quand c'est à nous, robot de remplacement exclu. */
  mine: boolean;
  offset: number | null;
  /** Le récit n'a pas rattrapé le serveur : la barre attend, pleine. */
  timerWaiting?: boolean;
  /** Un cheval de ce joueur est en train de bouger : le choix est fait. */
  acting?: boolean;
}

export function TurnBanner({
  game,
  room,
  camp,
  name,
  roll,
  mine,
  offset,
  timerWaiting = false,
  acting = false,
}: TurnBannerProps) {
  const active = game.status === 'playing';
  const rolling = game.phase === 'await-roll';
  // Le dé du tour courant seulement : la face du tour précédent induirait en
  // erreur celui qui n'a pas suivi des yeux.
  const die = roll !== null && roll.settled && roll.seat === game.current ? roll : null;

  const headline = !active
    ? 'Partie terminée'
    : acting
      ? mine
        ? 'Votre cheval avance'
        : `${name} avance`
      : mine
      ? rolling
        ? 'À vous — lancez le dé'
        : 'À vous — choisissez un cheval'
      : `${name} ${rolling ? 'lance le dé' : 'joue'}`;

  // « d'affilée » ne s'emploie pas à partir d'un seul élément : un premier 6 se
  // dit autrement. Et le rang de lancer est déjà annoncé par le dé lui-même, le
  // répéter ici ne ferait que le contredire sur une série de 6.
  const aside =
    game.sixStreak >= 2
      ? `${String(game.sixStreak)} six d’affilée`
      : game.sixStreak === 1
        ? mine
          ? 'un 6 — vous rejouez'
          : `un 6 — ${name} rejoue`
        : null;

  return (
    /* `role="status"` sur le conteneur, qui lui reste monté : c'est ce nœud-là
       qui porte l'annonce, et il ne bouge pas d'une phase à l'autre. */
    <div className="flex flex-col items-center gap-2" role="status" aria-live="polite">
      {/* La grille empile les deux bandeaux dans la même case. Sans
          `mode="wait"`, le sortant et l'entrant s'animent ensemble — avec, le
          bandeau partait d'abord et le suivant n'arrivait qu'après, laissant
          une image vide juste au-dessus du bouton, là où l'oeil revient à
          chaque tour (rapport, P2, axe D). Et sans la grille, la colonne
          gagnerait une ligne le temps du croisement : le bouton d'action
          sauterait à chaque phase, ce qui serait pire encore. */}
      <div className="grid h-11 place-items-center [&>*]:col-start-1 [&>*]:row-start-1">
        <AnimatePresence initial={false}>
          <motion.div
            data-bandeau=""
            key={`${String(game.current)}-${game.phase}-${String(active)}-${String(acting)}`}
            initial={{ y: 10, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -8, opacity: 0, scale: 0.96 }}
            transition={SPRING.badge}
            className="flex h-11 items-center gap-3 rounded-full py-1.5 pr-4 pl-1.5"
            style={{
              background: mine
                ? `linear-gradient(100deg, ${camp.color} 0%, ${camp.shade} 100%)`
                : 'rgb(4 16 12 / 0.45)',
              boxShadow: mine ? `0 0 0 1px ${camp.color}, var(--lift-2)` : 'inset 0 0 0 1px var(--line-soft)',
              color: mine ? camp.ink : 'var(--ink-hi)',
            }}
          >
            <span
              className="lacquer relative size-7 shrink-0"
              style={{
                background: `radial-gradient(120% 120% at 32% 24%, ${camp.color}, ${camp.shade})`,
              }}
            >
              {/* Le halo respire tant que la table attend ce joueur : on repère
                  de loin que rien n'est bloqué, seulement en attente. */}
              {active && (
                <span
                  className="anim-breathe absolute -inset-1 rounded-full"
                  style={{ background: camp.glow }}
                  aria-hidden="true"
                />
              )}
            </span>

            <span className="text-sm font-bold whitespace-nowrap">{headline}</span>

            {die !== null && <DieFace key={die.id} value={die.value} camp={camp} size={26} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Ligne réservée, même vide : elle apparaissait et disparaissait au fil
          des 6, et le plateau rapetissait de 3 % à chaque fois. */}
      <span
        className="h-4 text-[11px] leading-4 font-semibold tracking-[0.08em] whitespace-nowrap uppercase"
        style={{ color: 'var(--laiton-sur-ardoise)' }}
        aria-hidden={aside === null || !active}
      >
        {aside !== null && active ? aside : ''}
      </span>

      {active ? (
        <TimerBar
          deadline={room.turnDeadline}
          waiting={timerWaiting}
          offset={offset}
          totalMs={room.turnDurationMs}
          accent={mine ? 'var(--laiton-sur-ardoise)' : camp.color}
          label={mine ? 'Temps restant pour jouer' : `Temps restant pour ${name}`}
        />
      ) : (
        <div className="h-[5px] w-full" aria-hidden="true" />
      )}
    </div>
  );
}

/** Positions des points d'une face de dé, en fractions de la face. */
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.28, 0.28],
    [0.72, 0.72],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

/**
 * Face de dé posée, en ivoire.
 *
 * Elle ne remplace pas le jet en volume : elle en garde la trace une fois le dé
 * ramassé, là où le regard travaille. Le `key` du parent la fait rebondir à
 * chaque nouveau lancer, même si la valeur est la même.
 */
export function DieFace({ value, camp, size = 24 }: { value: number; camp: Camp; size?: number }) {
  const pips = PIPS[value] ?? PIPS[1] ?? [];
  return (
    <motion.span
      initial={{ scale: 0.4, rotate: -25, opacity: 0 }}
      animate={{ scale: 1, rotate: 0, opacity: 1 }}
      transition={SPRING.dice}
      className="relative inline-block shrink-0 rounded-[22%]"
      style={{
        width: size,
        height: size,
        background: 'linear-gradient(155deg, #fdf6e6 0%, #e6d5b4 100%)',
        boxShadow: 'inset 0 -2px 3px rgb(16 24 31 / 0.28), 0 2px 4px rgb(4 16 12 / 0.55)',
      }}
      role="img"
      aria-label={`Dé : ${String(value)}`}
    >
      {pips.map(([x, y], index) => (
        <span
          key={index}
          className="absolute rounded-full"
          style={{
            left: `${String(x * 100)}%`,
            top: `${String(y * 100)}%`,
            width: size * 0.17,
            height: size * 0.17,
            marginLeft: -size * 0.085,
            marginTop: -size * 0.085,
            background: camp.shade,
          }}
        />
      ))}
    </motion.span>
  );
}
