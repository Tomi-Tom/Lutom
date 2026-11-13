/**
 * Joueur automatique.
 *
 * Le robot ne décide qu'à partir d'une `GameView` : exactement ce qu'un humain
 * assis à sa place verrait. Il ne peut donc pas tricher, et il ne réimplémente
 * aucune règle — il choisit parmi les coups que le moteur lui donne (R146, D31).
 *
 * Il pèse chaque coup comme le ferait un joueur de cuisine attentif, dans cet
 * ordre de priorité : gagner, manger (la victime la plus avancée), rentrer un
 * cheval, mettre à l'abri un cheval menacé, sortir de l'écurie, monter dans
 * l'échelle, puis avancer — en évitant de poser un cheval à portée de dé d'un
 * adversaire quand un coup sûr existe.
 *
 * Il reste humain : un tempérament (gourmand, prudent…) déplace un peu les
 * poids, et un aléa léger lui fait parfois préférer un coup voisin quand deux
 * coups ordinaires se valent. Jamais au point de rater une victoire, une prise
 * ou une arrivée : ce sont les fautes qu'un joueur voit, et qui font dire que
 * le robot est bête plutôt que distrait.
 */

import { boardIndex, exitCell, HOME, isOnTrack, LADDER_START, LAST_TRACK, QUARTER } from './board.js';
import { elementAt, type Action, type LegalMove, type Rng } from './types.js';
import type { GameView } from './views.js';

/**
 * Tempérament d'un robot : deux curseurs autour de 1.
 *
 * `appetit` multiplie la valeur d'une prise, `prudence` le coût d'un cheval
 * laissé à portée d'un adversaire. Les écarts restent faibles : ils colorent le
 * jeu, ils ne le rendent pas absurde.
 */
export interface BotStyle {
  appetit: number;
  prudence: number;
}

export const NEUTRAL_STYLE: BotStyle = { appetit: 1, prudence: 1 };

/**
 * Tempérament attaché au nom des robots de la maison (`BOT_NAMES` du serveur).
 * Un nom absent prend le style neutre.
 */
export const BOT_STYLES: Readonly<Record<string, BotStyle>> = {
  Caramel: { appetit: 1, prudence: 1 },
  Éclair: { appetit: 1.1, prudence: 0.7 },
  Tempête: { appetit: 1.3, prudence: 0.8 },
  Bijou: { appetit: 0.9, prudence: 1.4 },
  Fripon: { appetit: 1.5, prudence: 0.9 },
  Pompon: { appetit: 0.9, prudence: 1.2 },
};

export function styleFor(name: string | undefined): BotStyle {
  return (name !== undefined ? BOT_STYLES[name] : undefined) ?? NEUTRAL_STYLE;
}

/** Probabilité de jouer un coup voisin quand deux coups ordinaires se valent. */
export const BOT_WANDER = 0.1;
/** Écart de score sous lequel deux coups « se valent ». */
const WANDER_MARGIN = 60;

/** Paliers de score : un palier supérieur l'emporte toujours sur la somme des inférieurs. */
const WIN = 100_000;
const HOME_BONUS = 900;

export interface ChooseOptions {
  /** Aléa du robot. Absent, le choix est déterministe : le meilleur coup. */
  rng?: Rng;
  style?: BotStyle;
}

/** Le premier coup d'une liste non vide ; lève si la liste est vide. */
function firstOf(moves: readonly LegalMove[]): LegalMove {
  return elementAt(moves, 0, 'coup');
}

/**
 * Nombre de valeurs de dé (0 à 6) qui permettraient à un adversaire de manger
 * un cheval posé en `position` (repère du siège `seat`).
 *
 * Approximation de joueur : on ignore les murs et l'interdiction de sauter, on
 * compte seulement les distances. L'échelle et le centre sont sûrs ; un refuge,
 * un mur de deux chevaux aussi.
 */
export function threatAt(view: GameView, seat: number, position: number, moving: number): number {
  if (!isOnTrack(position)) return 0;
  const cell = boardIndex(elementAt(view.quadrants, seat, 'siège'), position);
  if (view.options.sortieProtegee && cell % QUARTER === 0) {
    // Les cases de sortie des couleurs en jeu sont des refuges (R132).
    if (view.quadrants.includes(cell / QUARTER)) return 0;
  }
  if (view.options.barrage) {
    // Rejoindre un allié forme un mur : aucun adversaire ne le mange (R121).
    const own = elementAt(view.pawns, seat, 'siège');
    if (own.some((p, pawn) => pawn !== moving && p === position)) return 0;
  }
  const exits = view.options.sortie1ou6 ? 2 : 1;
  const faces = new Set<number>();
  let fromStable = 0;
  for (let other = 0; other < view.playerCount; other += 1) {
    if (other === seat) continue;
    const quadrant = elementAt(view.quadrants, other, 'siège');
    for (const p of elementAt(view.pawns, other, 'siège')) {
      if (p === -1) {
        if (exitCell(quadrant) === cell) fromStable = exits;
        continue;
      }
      if (!isOnTrack(p)) continue;
      for (let die = 1; die <= 6; die += 1) {
        if (p + die <= LAST_TRACK && boardIndex(quadrant, p + die) === cell) faces.add(die);
      }
    }
  }
  return Math.min(6, faces.size + fromStable);
}

/** Valeur d'un coup ; plus elle est haute, plus le robot en a envie. */
export function scoreMove(view: GameView, move: LegalMove, style: BotStyle = NEUTRAL_STYLE): number {
  const seat = view.seat;
  const own = elementAt(view.pawns, seat, 'siège');
  const race = view.options.victoireUnCheval;
  const needed = race ? 1 : view.pawnsPerPlayer;
  const home = own.filter((p) => p === HOME).length;

  if (move.to === HOME && home + 1 >= needed) return WIN;

  let score = 0;
  if (move.to === HOME) score += HOME_BONUS;

  if (move.captures) {
    const victim = elementAt(
      elementAt(view.pawns, move.captures.seat, 'siège'),
      move.captures.pawn,
      'cheval',
    );
    // Manger un cheval avancé lui coûte plus cher : c'est lui qu'on vise. La
    // prise passe devant l'arrivée au centre, et ne cède que devant un
    // véritable suicide (un cheval posé sous trois dés adverses ou plus).
    score += style.appetit * (1200 + 8 * Math.max(victim, 0));
  }

  // Chaque face qui menace pèse ce que le cheval a déjà parcouru. En course au
  // premier cheval, on accepte un peu plus de risque : la vitesse paie.
  const danger = (threat: number, position: number): number =>
    threat * (race ? 45 + 2.6 * Math.max(position, 0) : 60 + 3.5 * Math.max(position, 0));

  if (move.kind === 'out') {
    // En course au premier cheval, un cheval de plus compte moins qu'un
    // cheval de tête qui file ; en partie longue, c'est une vraie ressource.
    score += race ? 60 : 260;
  } else {
    const before = threatAt(view, seat, move.from, move.pawn);
    if (before > 0) score += style.prudence * danger(before, move.from);
    if (move.from < LADDER_START && move.to >= LADDER_START) score += race ? 60 : 160;
    // Avancer : en course, le cheval de tête compte double.
    score += (move.to - move.from) * 4 + move.to * (race ? 6 : 1);
  }

  const after = threatAt(view, seat, move.to, move.pawn);
  if (after > 0) score -= style.prudence * danger(after, move.to);
  return score;
}

/**
 * Coup retenu par le robot, ou `null` s'il n'a rien à jouer — auquel cas le
 * moteur a déjà passé la main tout seul (R91).
 *
 * Sans `rng`, le choix est déterministe : c'est ce que joue le serveur à la
 * place d'un joueur qui a laissé filer son temps.
 */
export function chooseMove(view: GameView, options: ChooseOptions = {}): LegalMove | null {
  const moves = view.legalMoves;
  if (moves.length === 0) return null;
  const style = options.style ?? NEUTRAL_STYLE;
  const ranked = moves
    .map((move) => ({ move, score: scoreMove(view, move, style) }))
    .sort((a, b) => b.score - a.score || a.move.pawn - b.move.pawn);
  const best = firstOf(ranked.map((entry) => entry.move));
  const top = elementAt(ranked, 0, 'coup');
  const second = ranked[1];
  const ordinary = (move: LegalMove): boolean => move.to !== HOME && move.captures === null;
  if (
    options.rng &&
    second &&
    ordinary(best) &&
    ordinary(second.move) &&
    top.score - second.score < WANDER_MARGIN &&
    options.rng.nextInt(1000) < BOT_WANDER * 1000
  ) {
    return second.move;
  }
  return best;
}

/** Action à envoyer au moteur pour le compte du robot. */
export function chooseAction(view: GameView, options: ChooseOptions = {}): Action {
  if (view.phase === 'await-roll') return { type: 'roll' };
  const move = chooseMove(view, options);
  if (!move) throw new Error('Aucun coup légal : le moteur aurait dû passer la main');
  return { type: 'move', pawn: move.pawn };
}
