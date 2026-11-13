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
  /** La fête de victoire se joue : le nom du gagnant, `null` sinon. */
  ending?: string | null;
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
  ending = null,
}: TurnBannerProps) {
  const active = game.status === 'playing';
  const rolling = game.phase === 'await-roll';
  // Le dé du tour courant seulement : la face du tour précédent induirait en
  // erreur celui qui n'a pas suivi des yeux.
  // Et seulement **posé** : avant, la face s'écrivait ici dès 0 ms, pendant
  // que le dé roulait encore dans le couvercle.
  const die = roll !== null && roll.settled && roll.seat === game.current ? roll : null;

  const headline = ending !== null
    ? `${ending} gagne la course !`
    : !active
    ? 'Partie terminée'
    : acting
      ? mine
        ? 'Votre cheval avance'
        : `${name} avance`
      : mine
      ? rolling
        ? 'À vous : lancez le dé'
        : 'À vous : choisissez un cheval'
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

  const sub = !active
    ? ''
    : mine
      ? rolling
        ? 'Bouton « Lancer le dé » ou barre d’espace.'
        : 'Cliquez un cheval, ou sa case entourée au crayon.'
      : camp.label;

  return (
    /* `role="status"` sur le conteneur, qui lui reste monté : c'est ce nœud-là
       qui porte l'annonce, et il ne bouge pas d'une phase à l'autre. */
    <div
      className={`etiquette${mine ? ' etiquette-moi' : ''}`}
      role="status"
      aria-live="polite"
      style={{ ['--camp' as string]: camp.color }}
    >
      {/* Le titre et le sous-titre gardent leur place : l'étiquette ne change
          pas de taille d'une phase à l'autre (audit table, n° 8). */}
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          data-bandeau=""
          key={`${String(game.current)}-${game.phase}-${String(active)}-${String(acting)}-${ending ?? ''}`}
          className="etiquette-titre"
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -6, opacity: 0 }}
          transition={SPRING.badge}
        >
          {headline}
          {die !== null && <DieFace key={die.id} value={die.value} camp={camp} size={34} />}
        </motion.span>
      </AnimatePresence>
      <span className="etiquette-sous">{aside !== null && active ? aside : sub}</span>

      <span className="etiquette-minuterie">
        {active && (
          <TimerBar
            deadline={room.turnDeadline}
            waiting={timerWaiting}
            offset={offset}
            totalMs={room.turnDurationMs}
            accent={mine ? 'var(--rouge-tampon)' : camp.color}
            label={mine ? 'Temps restant pour jouer' : `Temps restant pour ${name}`}
            height={4}
          />
        )}
      </span>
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
        background: 'radial-gradient(circle at 32% 26%, #FBF3DE, #E8D9B3 60%, #D1BE92)',
        boxShadow: 'inset 0 -2px 3px rgb(80 60 30 / 0.3), 0 2px 3px rgb(20 14 8 / 0.45)',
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
            background: value === 1 ? '#9E3524' : '#2B2620',
          }}
        />
      ))}
    </motion.span>
  );
}
