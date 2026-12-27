/**
 * La table sur un seul téléphone : la même partie, sans serveur.
 *
 * Elle tient dans le navigateur le rôle du salon (`server/src/rooms.ts`) : elle
 * garde le `GameState`, fait jouer les robots, et émet les mêmes `SyncPayload`.
 * Tout ce qui est en aval — file d'affichage, sons, écrans — ne voit donc pas la
 * différence. Aucune règle ici : le moteur décide, comme en ligne.
 *
 * Pas d'échéance de tour : autour d'un téléphone, la table se surveille seule.
 */

import {
  applyAction,
  botThinkMs,
  chooseAction,
  createGame,
  dedupeEquivalentMoves,
  displayMs,
  sanitizeOptions,
  styleFor,
  viewFor,
  type Action,
  type GameEvent,
  type GameState,
  type RoomOptions,
  type Rng,
  type SyncPayload,
} from '@lutom/engine';

export interface PlaceLocale {
  nom: string;
  robot: boolean;
}

/** Ce qui survit à un rechargement : rien que des données. */
export interface PartieLocale {
  places: PlaceLocale[];
  game: GameState;
}

/** Tirage uniforme sur le générateur du navigateur, comme le serveur sur celui de Node. */
export const hasardDuNavigateur: Rng = {
  nextInt: (max) => {
    const plafond = Math.floor(0x1_0000_0000 / max) * max;
    const tirage = new Uint32Array(1);
    do crypto.getRandomValues(tirage);
    while ((tirage[0] ?? 0) >= plafond);
    return (tirage[0] ?? 0) % max;
  },
};

export interface SortiesLocales {
  sync: (payload: SyncPayload) => void;
  /** Appelée à chaque changement ; `null` quand la partie est finie. */
  garder: (partie: PartieLocale | null) => void;
}

export class TableLocale {
  private partie: PartieLocale | null = null;
  private robot: ReturnType<typeof setTimeout> | null = null;
  /** Fin de l'affichage du dernier coup : les robots attendent qu'on l'ait vu. */
  private vuJusqua = 0;
  private secoue: number | null = null;

  constructor(
    private readonly sorties: SortiesLocales,
    private readonly rng: Rng = hasardDuNavigateur,
  ) {}

  get enCours(): boolean {
    return this.partie !== null;
  }

  commencer(places: readonly PlaceLocale[], options: RoomOptions): void {
    if (!places.some((place) => !place.robot)) throw new Error('Il faut au moins une personne à la table');
    const game = createGame({ playerCount: places.length, options }, this.rng);
    this.poser({ places: places.map((place) => ({ ...place })), game });
  }

  reprendre(partie: PartieLocale): void {
    this.poser(partie);
  }

  /** Les mêmes joueurs, une nouvelle partie. */
  rejouer(options?: RoomOptions): void {
    if (this.partie === null) return;
    this.commencer(this.partie.places, options ?? this.partie.game.options);
  }

  jouer(action: Action): void {
    const partie = this.partie;
    if (partie === null) throw new Error('Aucune partie en cours');
    const siege = partie.game.current;
    const pas = applyAction(partie.game, action, this.rng, siege);
    if (this.secoue === siege && action.type === 'move') this.secoue = null;
    for (const event of pas.events) if (event.type === 'pawn-captured') this.secoue = event.seat;
    this.partie = { ...partie, game: pas.state };
    this.vuJusqua = Math.max(Date.now(), this.vuJusqua) + displayMs(pas.events);
    this.diffuser(pas.events);
    this.reveillerRobot();
  }

  /** On quitte l'écran : plus rien ne joue, la partie reste gardée. */
  fermer(): void {
    if (this.robot !== null) clearTimeout(this.robot);
    this.robot = null;
    this.partie = null;
  }

  private poser(partie: PartieLocale): void {
    this.fermer();
    this.partie = partie;
    this.vuJusqua = Date.now();
    this.secoue = null;
    this.diffuser([]);
    this.reveillerRobot();
  }

  private reveillerRobot(): void {
    if (this.robot !== null) clearTimeout(this.robot);
    this.robot = null;
    const partie = this.partie;
    if (partie === null || partie.game.status !== 'playing') return;
    const siege = partie.game.current;
    const place = partie.places[siege];
    if (place?.robot !== true) return;
    const vue = viewFor(partie.game, siege);
    const reflexion = botThinkMs(
      {
        phase: partie.game.phase,
        choices: dedupeEquivalentMoves(vue.legalMoves).length,
        shaken: this.secoue === siege,
      },
      this.rng,
    );
    this.robot = setTimeout(
      () => this.jouer(chooseAction(vue, { rng: this.rng, style: styleFor(place.nom) })),
      Math.max(0, this.vuJusqua - Date.now()) + reflexion,
    );
  }

  private diffuser(events: GameEvent[]): void {
    const partie = this.partie;
    if (partie === null) return;
    const finie = partie.game.status === 'finished';
    this.sorties.garder(finie ? null : partie);
    this.sorties.sync({ ...vueLocale(partie), events, serverNow: Date.now() });
  }
}

/**
 * Ce que l'écran voit : la partie depuis la place de celui qui a la main.
 * Pendant le tour d'un robot, la vue est celle de la première personne assise :
 * elle ne donne aucun coup à jouer.
 */
export function vueLocale({ places, game }: PartieLocale): Pick<SyncPayload, 'room' | 'game'> {
  const premier = Math.max(0, places.findIndex((place) => !place.robot));
  const siege = places[game.current]?.robot === false ? game.current : premier;
  return {
    room: {
      code: '',
      status: game.status === 'finished' ? 'finished' : 'playing',
      options: game.options,
      hostId: idLocal(premier),
      minPlayers: 2,
      maxPlayers: 4,
      players: places.map((place, seat) => ({
        id: idLocal(seat),
        name: place.nom,
        seat,
        connected: true,
        isHost: seat === premier,
        isBot: place.robot,
        standIn: false,
      })),
      turnDeadline: null,
      turnDurationMs: 0,
    },
    game: viewFor(game, siege),
  };
}

export const idLocal = (seat: number): string => `ici-${String(seat)}`;

/** Une partie relue de l'appareil, ou `null` si elle ne tient pas debout. */
export function relire(brut: unknown): PartieLocale | null {
  try {
    const { places, game } = brut as PartieLocale;
    if (!Array.isArray(places) || places.length !== game.playerCount || game.status !== 'playing') return null;
    if (!places.every((place) => typeof place.nom === 'string' && typeof place.robot === 'boolean')) return null;
    if (game.pawns.length !== game.playerCount || game.quadrants.length !== game.playerCount) return null;
    if (!places.some((place) => !place.robot)) return null;
    sanitizeOptions(game.options);
    viewFor(game, game.current);
    return { places, game };
  } catch {
    return null;
  }
}
