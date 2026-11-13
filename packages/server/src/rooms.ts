/**
 * Gestion des tables en mémoire.
 *
 * Le serveur est l'unique autorité : il détient le `GameState` complet, tire
 * les dés, et n'envoie à chaque joueur que `viewFor(state, seat)`. Toute action
 * reçue est rejouée par le moteur, qui refuse lui-même les coups illégaux — le
 * client ne fait que proposer.
 *
 * Rien ici ne réimplémente une règle : `legalMoves` reste la source de vérité
 * unique, consommée par le client, le robot et le passage de main automatique.
 */

import { randomInt, randomUUID } from 'node:crypto';

import {
  applyAction,
  chooseAction,
  createGame,
  IllegalActionError,
  botThinkMs,
  dedupeEquivalentMoves,
  displayMs,
  sanitizeOptions,
  styleFor,
  timeoutTurn,
  TURN_TIMEOUT_MS,
  viewFor,
  type Action,
  type GameEvent,
  type GameState,
  type Rng,
  type RoomOptions,
} from '@lutom/engine';

import type { JoinResult, PlayerInfo, RoomStatus, RoomView, SyncPayload } from '@lutom/engine';

/**
 * Une minuterie, quel que soit l'hôte.
 *
 * `NodeJS.Timeout` n'existe pas dans un Worker, où `setTimeout` rend un nombre.
 * Ce serveur tourne désormais dans les deux : on déduit le type de l'hôte
 * plutôt que d'en nommer un.
 */
type Timer = ReturnType<typeof setTimeout>;

/**
 * Détache une minuterie du processus, **si l'hôte sait le faire**.
 *
 * `.unref()` n'existe pas dans un Worker : l'appeler sans précaution y lève une
 * exception au démarrage, et le Durable Object ne sert plus rien. Sous Node,
 * l'appel garde sa raison d'être — sans lui, un serveur de développement refuse
 * de s'arrêter au Ctrl-C.
 */
function unrefIfPossible(timer: Timer): void {
  (timer as { unref?: () => void }).unref?.();
}

/**
 * Temps laissé au joueur pour chaque décision, dé et déplacement compris.
 *
 * Le compteur repart à chaque action plutôt qu'à chaque tour : lancer puis
 * jouer sont deux décisions distinctes (R21), et un joueur qui relance sur un 6
 * ne doit pas être puni d'avoir bien joué. Il part à la **fin de l'affichage**
 * du coup précédent (`displayMs`), pour que la barre parte pleine au moment
 * où le joueur peut agir. La valeur vit dans `engine/src/pacing.ts`.
 */
export { TURN_TIMEOUT_MS };
/**
 * Temps minimal rendu à la table quand un joueur revient après qu'elle s'est
 * vidée : l'échéance reprend où elle en était, sans tomber à zéro.
 */
const MIN_RESUME_MS = 5_000;
/**
 * Délai de grâce avant qu'un robot ne prenne la main d'un joueur déconnecté.
 * Assez long pour absorber une coupure de réseau, assez court pour ne pas
 * figer la table.
 */
export const STAND_IN_DELAY_MS = 15_000;
/** Une table que plus personne ne regarde est recyclée au bout de ce délai. */
export const EMPTY_ROOM_TTL_MS = 15 * 60_000;

/** Garde-fou global : au-delà, le serveur refuse d'ouvrir des tables. */
const MAX_ROOMS = 500;
/**
 * Quotas par origine, volontairement généreux : des amis derrière la même
 * connexion (un foyer, un bureau, un réseau mobile) partagent une seule
 * adresse, et un plafond serré les bloquerait tous pour rien. Il s'agit de
 * couper une boucle emballée, pas de rationner l'usage normal.
 */
const MAX_ROOMS_PER_ORIGIN = 20;
const MAX_ROOMS_PER_ORIGIN_PER_MINUTE = 30;
const MAX_JOINS_PER_ORIGIN_PER_MINUTE = 60;
const RATE_WINDOW_MS = 60_000;


/** Noms des robots, dans l'ordre où ils s'installent. */
const BOT_NAMES = ['Caramel', 'Éclair', 'Tempête', 'Bijou', 'Fripon', 'Pompon'];

/** Alphabet sans caractères confondables : ni O/0, ni I/1. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const MAX_NAME_LENGTH = 16;

/** Aléa adossé au générateur cryptographique de Node. */
const rng: Rng = { nextInt: (maxExclusive: number) => randomInt(0, maxExclusive) };

/**
 * Délai fixe imposé aux robots par l'environnement, pour les scénarios de bout
 * en bout qui veulent des robots rapides. Lu à chaque appel plutôt qu'au
 * chargement du module : le scénario doit pouvoir l'imposer sans ordonner ses
 * imports. Absent, les robots suivent le tempo de `pacing.ts`.
 */
function forcedBotDelayMs(): number | null {
  const raw = process.env.LUTOM_BOT_DELAY_MS;
  if (raw === undefined) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export interface RoomManagerConfig {
  minPlayers: number;
  maxPlayers: number;
}

/** Lutom se joue de 2 à 4 : une table démarre dès que deux joueurs sont assis. */
export const DEFAULT_ROOM_CONFIG: RoomManagerConfig = { minPlayers: 2, maxPlayers: 4 };

interface ServerPlayer {
  /** Identifiant public, diffusé dans `RoomView`. */
  id: string;
  /** Jeton secret de reconnexion, jamais diffusé aux autres joueurs. */
  token: string;
  name: string;
  /** Siège, donc ordre de jeu. Toujours dans 0..n-1, sans trou. */
  seat: number;
  socketId: string | null;
  isBot: boolean;
  standIn: boolean;
  standInTimer: Timer | null;
}

interface Room {
  code: string;
  hostId: string;
  status: RoomStatus;
  options: RoomOptions;
  players: ServerPlayer[];
  game: GameState | null;
  turnTimer: Timer | null;
  turnDeadline: number | null;
  /**
   * Temps qui restait à la décision en cours quand la table s'est vidée ; il
   * reprend au retour du premier joueur. `null` : rien de suspendu.
   */
  turnRemaining: number | null;
  botTimer: Timer | null;
  /**
   * Heure serveur à laquelle les clients auront fini d'afficher le dernier
   * coup (`displayMs`, mis bout à bout). Les robots et l'échéance du joueur
   * suivant partent de là, pas de l'action serveur.
   */
  displayUntil: number;
  /** Siège qui vient de se faire manger un cheval : son robot hésite un peu plus. */
  shakenSeat: number | null;
  /** Origine de la création, pour le bridage. */
  origin: string;
  emptySince: number | null;
}

export interface Emitter {
  toSocket(socketId: string, payload: SyncPayload): void;
  notice(socketId: string, message: string, tone: 'info' | 'error'): void;
}

/**
 * Une table telle qu'elle survit à un redémarrage : rien que des données.
 *
 * Ni socket, ni minuterie : les premiers meurent avec le processus, les
 * secondes se réarment toutes seules au retour du premier joueur. Le jeton de
 * chaque siège, lui, doit être conservé — c'est la seule chose qui permet à un
 * joueur de retrouver sa place et sa couleur après coup.
 */
export interface PersistedRoom {
  code: string;
  hostId: string;
  status: RoomStatus;
  options: RoomOptions;
  players: { id: string; token: string; name: string; seat: number; isBot: boolean }[];
  game: GameState | null;
  origin: string;
}

/**
 * Où les tables survivent au processus qui les tient.
 *
 * Sans magasin, elles vivent dans une `Map` et disparaissent au moindre
 * redéploiement : une partie à quatre en cours s'évapore, et les joueurs n'ont
 * même pas de message pour l'expliquer. Le stockage d'un Durable Object répond
 * exactement à ce besoin, sans service tiers.
 *
 * Les écritures ne rendent pas de promesse : le gestionnaire est synchrone de
 * bout en bout, et le rendre asynchrone pour la persistance reviendrait à
 * réécrire chaque règle de table. L'implémentation garde donc la main sur son
 * propre ordonnancement — dans un Durable Object, monofilaire, rien ne s'y
 * croise.
 */
export interface RoomStore {
  /** Les tables retrouvées au démarrage. */
  loadAll(): Promise<PersistedRoom[]>;
  put(room: PersistedRoom): void;
  drop(code: string): void;
}

/** Erreur métier : le serveur la renvoie telle quelle dans l'accusé. */
export class RoomError extends Error {}

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') throw new RoomError('Pseudo invalide');
  const name = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
  if (name.length === 0) throw new RoomError('Il faut un pseudo');
  return name;
}

export function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') throw new RoomError('Code invalide');
  const code = raw.trim().toUpperCase();
  if (code.length !== CODE_LENGTH) throw new RoomError('Code invalide');
  return code;
}

/** Un index de cheval reçu du réseau doit être un entier plausible. */
export function sanitizePawn(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 3) {
    throw new RoomError('Cheval invalide');
  }
  return raw;
}

/**
 * Options normalisées par le moteur, erreur traduite pour le client.
 *
 * C'est ici que passe l'incompatibilité `barrage` + `aucunSaut` : le moteur la
 * refuse, quoi qu'ait envoyé le client (R102, R138). Le serveur ne recopie pas
 * la règle, il la laisse au seul endroit qui la connaît.
 */
export function safeOptions(raw: unknown): RoomOptions {
  try {
    return sanitizeOptions(raw);
  } catch (error) {
    if (error instanceof IllegalActionError) throw new RoomError(error.message);
    throw error;
  }
}

/**
 * Ce qu'on écrit d'une table, et rien de plus.
 *
 * `standIn` n'en fait pas partie : c'est un état de session, reconstruit au
 * chargement selon qui est là. La copie est explicite plutôt qu'un `...room`
 * filtré : une minuterie ou une socket qui se glisserait dans le magasin y
 * arriverait en `null` sans prévenir, et on ne le verrait qu'au retour.
 */
function snapshot(room: Room): PersistedRoom {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    options: room.options,
    players: room.players.map((player) => ({
      id: player.id,
      token: player.token,
      name: player.name,
      seat: player.seat,
      isBot: player.isBot,
    })),
    game: room.game,
    origin: room.origin,
  };
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  /** socketId -> table et joueur, pour retrouver le contexte sans le client. */
  private readonly sessions = new Map<string, { code: string; playerId: string }>();
  /** origine -> horodatages des tables créées, pour brider les rafales. */
  private readonly creations = new Map<string, number[]>();
  /** origine -> horodatages des tentatives d'entrée. */
  private readonly joins = new Map<string, number[]>();
  private readonly config: RoomManagerConfig;
  private readonly sweeper: Timer;

  constructor(
    private readonly emitter: Emitter,
    config: Partial<RoomManagerConfig> = {},
    /** Absent, les tables ne vivent qu'en mémoire. */
    private readonly store?: RoomStore,
  ) {
    this.config = { ...DEFAULT_ROOM_CONFIG, ...config };
    if (this.config.minPlayers < 2 || this.config.maxPlayers > 4) {
      throw new RangeError('Lutom se joue de 2 à 4 joueurs');
    }
    this.sweeper = setInterval(() => this.sweep(), RATE_WINDOW_MS);
    unrefIfPossible(this.sweeper);
  }

  /** Nombre de tables ouvertes, pour les sondes de diagnostic. */
  size(): number {
    return this.rooms.size;
  }

  /** Arrête le ménage. Utile aux tests et à un hôte qui referme proprement. */
  stop(): void {
    clearInterval(this.sweeper);
  }

  /**
   * Reprend les tables laissées par le processus précédent.
   *
   * Aucune socket ne survit à un redéploiement : tout le monde revient par
   * `room:join` avec son jeton, chemin déjà éprouvé par les reconnexions
   * ordinaires. En attendant, les sièges humains d'une partie en cours passent
   * en remplacement — c'est exactement l'état où les laisse une déconnexion, et
   * la table peut donc continuer dès qu'un seul joueur revient (R72).
   */
  async restore(): Promise<number> {
    if (!this.store) return 0;
    const saved = await this.store.loadAll();
    const now = Date.now();
    for (const entry of saved) {
      if (this.rooms.has(entry.code)) continue;
      this.rooms.set(entry.code, {
        code: entry.code,
        hostId: entry.hostId,
        status: entry.status,
        options: entry.options,
        players: entry.players.map((player) => ({
          ...player,
          socketId: null,
          standIn: entry.status === 'playing' && !player.isBot,
          standInTimer: null,
        })),
        game: entry.game,
        turnTimer: null,
        turnDeadline: null,
        turnRemaining: null,
        botTimer: null,
        displayUntil: 0,
        shakenSeat: null,
        origin: entry.origin,
        // Personne ne regarde encore : le recyclage des tables abandonnées
        // court à partir de maintenant, pas à partir d'un temps disparu.
        emptySince: now,
      });
    }
    return saved.length;
  }

  // ── salon ──────────────────────────────────────────────────────────────

  createRoom(
    socketId: string,
    name: string,
    options: unknown,
    /**
     * Ce qui identifie l'auteur au-delà du socket : une adresse, en général.
     * Le bridage porte là-dessus, car ouvrir un socket neuf ne coûte rien.
     */
    origin: string = socketId,
  ): JoinResult {
    // Le pseudo et les options sont validés avant d'inscrire quoi que ce soit :
    // une demande refusée ne doit laisser aucune trace.
    const player = sanitizeName(name);
    const sanitized = safeOptions(options);
    this.throttleCreation(origin);
    if (this.rooms.size >= MAX_ROOMS) {
      throw new RoomError('Trop de tables ouvertes, réessayez plus tard');
    }
    this.detach(socketId);

    const room: Room = {
      code: this.freshCode(),
      hostId: '',
      status: 'lobby',
      options: sanitized,
      players: [],
      game: null,
      turnTimer: null,
      turnDeadline: null,
      turnRemaining: null,
      botTimer: null,
      displayUntil: 0,
      shakenSeat: null,
      origin,
      emptySince: null,
    };
    const host = this.addPlayer(room, socketId, player);
    room.hostId = host.id;
    this.rooms.set(room.code, room);
    this.broadcast(room, []);
    return { code: room.code, playerId: host.id, token: host.token };
  }

  joinRoom(
    socketId: string,
    code: string,
    name: string,
    token?: string,
    origin: string = socketId,
  ): JoinResult {
    const wanted = sanitizeName(name);
    // Le bridage passe avant la recherche de la table : sinon, essayer des
    // codes au hasard ne coûterait rien et la force brute sur quatre lettres
    // deviendrait envisageable.
    this.throttleJoin(origin);
    const room = this.requireRoom(code);

    const existing =
      typeof token === 'string' && token.length > 0
        ? room.players.find((candidate) => candidate.token === token)
        : undefined;
    this.detach(socketId, existing ? room : undefined);

    if (existing) {
      // Reconnexion : le siège et l'état de la partie sont conservés.
      if (existing.socketId && existing.socketId !== socketId) {
        this.emitter.notice(
          existing.socketId,
          'Votre place a été reprise sur un autre appareil',
          'error',
        );
        this.sessions.delete(existing.socketId);
      }
      existing.socketId = socketId;
      existing.isBot = false;
      existing.name = this.availableName(room, existing, wanted);
      room.emptySince = null;
      this.sessions.set(socketId, { code: room.code, playerId: existing.id });
      if (existing.standIn) {
        this.noticeAll(room, `${existing.name} est de retour et reprend sa main`, 'info');
      }
      this.endStandIn(existing);
      // Le retour d'un joueur réveille la table si elle dormait, sans toucher
      // à l'échéance de celui qui a la main.
      this.refreshTimers(room);
      this.broadcast(room, []);
      return { code: room.code, playerId: existing.id, token: existing.token };
    }

    if (room.status === 'playing') throw new RoomError('La partie a déjà commencé');
    if (room.players.length >= this.config.maxPlayers) {
      throw new RoomError('Cette table est complète');
    }
    const player = this.addPlayer(room, socketId, wanted);
    this.broadcast(room, []);
    return { code: room.code, playerId: player.id, token: player.token };
  }

  /**
   * Changement de place.
   *
   * Les sièges sont l'ordre de jeu et doivent rester contigus : on échange donc
   * deux joueurs au lieu de laisser un trou. Une place libre n'existe que
   * au-delà du dernier siège occupé, et la prendre ne change rien.
   */
  setSeat(socketId: string, requested: number): void {
    const { room, player } = this.requireSession(socketId);
    if (room.status !== 'lobby') {
      throw new RoomError('Impossible de changer de place, la partie est en cours');
    }
    if (
      typeof requested !== 'number' ||
      !Number.isInteger(requested) ||
      requested < 0 ||
      requested >= this.config.maxPlayers
    ) {
      throw new RoomError('Siège invalide');
    }
    const other = room.players.find((candidate) => candidate.seat === requested);
    if (other && other !== player) {
      other.seat = player.seat;
      player.seat = requested;
    }
    this.reseal(room);
    this.broadcast(room, []);
  }

  /** Installe un robot sur une place libre, pour jouer à moins de quatre. */
  addBot(socketId: string, requested: number): void {
    const { room, player } = this.requireSession(socketId);
    // Composer la table est une décision d'hôte : sans ce garde-fou, n'importe
    // qui peut retirer un robot juste avant le lancement et bloquer la partie.
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte gère les robots');
    if (room.status !== 'lobby') throw new RoomError('La partie est en cours');
    if (room.players.length >= this.config.maxPlayers) {
      throw new RoomError('Cette table est complète');
    }
    if (
      typeof requested !== 'number' ||
      !Number.isInteger(requested) ||
      requested < 0 ||
      requested >= this.config.maxPlayers
    ) {
      throw new RoomError('Siège invalide');
    }
    if (room.players.some((candidate) => candidate.seat === requested)) {
      throw new RoomError('Cette place est déjà prise');
    }

    const taken = new Set(room.players.map((candidate) => candidate.name));
    const name = BOT_NAMES.find((candidate) => !taken.has(candidate)) ?? 'Robot';
    room.players.push({
      id: randomUUID(),
      token: randomUUID(),
      name,
      seat: requested,
      socketId: null,
      isBot: true,
      standIn: false,
      standInTimer: null,
    });
    this.reseal(room);
    this.broadcast(room, []);
  }

  removeBot(socketId: string, requested: number): void {
    const { room, player } = this.requireSession(socketId);
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte gère les robots');
    if (room.status !== 'lobby') throw new RoomError('La partie est en cours');
    const bot = room.players.find((candidate) => candidate.seat === requested && candidate.isBot);
    if (!bot) throw new RoomError('Aucun robot à cette place');
    room.players = room.players.filter((candidate) => candidate !== bot);
    this.reseal(room);
    this.broadcast(room, []);
  }

  /** Les variantes se règlent au salon, par l'hôte seul, et se figent au départ. */
  setOptions(socketId: string, options: unknown): void {
    const { room, player } = this.requireSession(socketId);
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte peut changer les options');
    if (room.status !== 'lobby') throw new RoomError('La partie est en cours');
    room.options = safeOptions(options);
    this.broadcast(room, []);
  }

  startGame(socketId: string): void {
    const { room, player } = this.requireSession(socketId);
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte peut lancer la partie');
    if (room.status === 'playing') throw new RoomError('La partie est déjà lancée');
    this.reseal(room);
    const playerCount = room.players.length;
    if (playerCount < this.config.minPlayers) {
      throw new RoomError(`Il faut au moins ${String(this.config.minPlayers)} joueurs à la table`);
    }
    if (playerCount > this.config.maxPlayers) {
      throw new RoomError('Cette table est complète');
    }

    // Dernier passage par le moteur avant de figer : même si les options ont
    // été posées au salon, c'est lui qui a le dernier mot.
    room.game = createGame({ playerCount, options: room.options }, rng);
    room.options = room.game.options;
    room.status = 'playing';
    this.afterGameChange(room, []);
  }

  /**
   * Ramène la table au salon après une partie. On ne relance pas directement :
   * un joueur a pu partir entre-temps, et la table peut vouloir changer les
   * variantes avant la revanche.
   */
  rematch(socketId: string): void {
    const { room, player } = this.requireSession(socketId);
    if (player.id !== room.hostId) throw new RoomError('Seul l’hôte peut lancer une revanche');
    if (room.status !== 'finished') throw new RoomError('La partie n’est pas terminée');
    this.clearTimers(room);
    room.game = null;
    room.status = 'lobby';
    this.reseal(room);
    this.broadcast(room, []);
  }

  // ── jeu ────────────────────────────────────────────────────────────────

  /** Lancer le dé. La valeur est tirée par le moteur, jamais par le client. */
  roll(socketId: string): void {
    const { room, player } = this.requireSession(socketId);
    this.runAction(room, player.seat, { type: 'roll' });
  }

  /** Déplacer un cheval du nombre exact du dé déjà lancé. */
  move(socketId: string, pawn: unknown): void {
    const index = sanitizePawn(pawn);
    const { room, player } = this.requireSession(socketId);
    this.runAction(room, player.seat, { type: 'move', pawn: index });
  }

  // ── départs ────────────────────────────────────────────────────────────

  leave(socketId: string): void {
    const session = this.sessions.get(socketId);
    if (!session) return;
    this.sessions.delete(socketId);
    const room = this.rooms.get(session.code);
    if (!room) return;
    const player = room.players.find((candidate) => candidate.id === session.playerId);
    if (!player) return;
    this.removePlayer(room, player);
  }

  disconnect(socketId: string): void {
    const session = this.sessions.get(socketId);
    if (!session) return;
    this.sessions.delete(socketId);
    const room = this.rooms.get(session.code);
    if (!room) return;
    const player = room.players.find((candidate) => candidate.id === session.playerId);
    if (!player) return;
    player.socketId = null;

    // En partie, le siège est gardé : un robot joue le temps que le joueur
    // revienne, plutôt que de laisser la table attendre dans le vide.
    if (room.status === 'playing') {
      player.standInTimer = setTimeout(() => this.beginStandIn(room, player), STAND_IN_DELAY_MS);
    } else {
      // Hors partie, une déconnexion libère simplement la place.
      room.players = room.players.filter((candidate) => candidate !== player);
      if (room.players.every((candidate) => candidate.isBot)) {
        this.destroy(room);
        return;
      }
      if (room.hostId === player.id) room.hostId = this.nextHost(room, player);
      this.reseal(room);
    }
    if (room.players.every((candidate) => candidate.socketId === null)) {
      room.emptySince = Date.now();
    }
    // Plus personne pour regarder : on suspend minuteries et robots. Sinon,
    // rien ne change pour celui qui a la main.
    this.refreshTimers(room);
    this.broadcast(room, []);
  }

  // ── interne ────────────────────────────────────────────────────────────

  /**
   * Détache le socket de la table où il se trouvait éventuellement.
   * Sans cela, un même socket peut semer des tables où il reste inscrit comme
   * connecté : elles ne deviennent jamais vides et ne sont jamais recyclées.
   */
  private detach(socketId: string, keep?: Room): void {
    const session = this.sessions.get(socketId);
    if (!session) return;
    const room = this.rooms.get(session.code);
    if (room && room === keep) return;
    this.sessions.delete(socketId);
    if (!room) return;
    const player = room.players.find((candidate) => candidate.id === session.playerId);
    if (!player) return;
    this.removePlayer(room, player);
  }

  /**
   * Bridage des créations.
   *
   * L'horodatage n'est enregistré qu'une fois tous les contrôles passés : une
   * demande refusée ne doit pas consommer de quota, sinon un client qui insiste
   * s'enfonce tout seul et reste bloqué bien après avoir cessé.
   */
  private throttleCreation(origin: string): void {
    const now = Date.now();
    const recent = (this.creations.get(origin) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
    if (recent.length >= MAX_ROOMS_PER_ORIGIN_PER_MINUTE) {
      throw new RoomError('Trop de tables créées, patientez une minute');
    }
    const held = [...this.rooms.values()].filter((room) => room.origin === origin).length;
    if (held >= MAX_ROOMS_PER_ORIGIN) {
      throw new RoomError('Trop de tables ouvertes depuis cette connexion');
    }
    recent.push(now);
    this.creations.set(origin, recent);
  }

  private throttleJoin(origin: string): void {
    const now = Date.now();
    const recent = (this.joins.get(origin) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
    if (recent.length >= MAX_JOINS_PER_ORIGIN_PER_MINUTE) {
      throw new RoomError('Trop de tentatives, patientez un instant');
    }
    recent.push(now);
    this.joins.set(origin, recent);
  }

  private addPlayer(room: Room, socketId: string, name: string): ServerPlayer {
    // Plus petit siège libre, et pas `players.length` : une table terminée peut
    // avoir un trou (les sièges y sont figés), et deux joueurs se retrouveraient
    // sur la même place.
    const taken = new Set(room.players.map((candidate) => candidate.seat));
    let seat = 0;
    while (taken.has(seat)) seat += 1;

    const player: ServerPlayer = {
      id: randomUUID(),
      token: randomUUID(),
      name: this.availableName(room, null, name),
      seat,
      socketId,
      isBot: false,
      standIn: false,
      standInTimer: null,
    };
    room.players.push(player);
    room.emptySince = null;
    this.sessions.set(socketId, { code: room.code, playerId: player.id });
    return player;
  }

  /**
   * Recale les sièges sur 0..n-1 sans trou.
   *
   * Le moteur numérote les sièges de 0 à `playerCount - 1` et en déduit le
   * quadrant : un trou dans la numérotation ferait sortir `viewFor` de son
   * domaine. On ne recale jamais en cours de partie, où les sièges sont figés.
   */
  private reseal(room: Room): void {
    // Hors du salon, les sièges sont figés : renuméroter derrière un joueur
    // parti ferait basculer les couleurs des autres en plein jeu.
    if (room.status !== 'lobby') return;
    room.players.sort((a, b) => a.seat - b.seat);
    room.players.forEach((player, index) => {
      player.seat = index;
    });
  }

  private runAction(room: Room, seat: number, action: Action): void {
    if (!room.game || room.status !== 'playing') throw new RoomError('Aucune partie en cours');
    try {
      // Le siège est passé au moteur : c'est lui qui refuse une action venue
      // d'un joueur qui n'a pas la main (R23).
      const step = applyAction(room.game, action, rng, seat);
      room.game = step.state;
      if (room.shakenSeat === seat && action.type === 'move') room.shakenSeat = null;
      this.afterGameChange(room, step.events);
    } catch (error) {
      if (error instanceof IllegalActionError) throw new RoomError(error.message);
      throw error;
    }
  }

  /** Recalcule les minuteries et diffuse le nouvel état après chaque action. */
  private afterGameChange(room: Room, events: GameEvent[]): void {
    if (room.game?.status === 'finished') room.status = 'finished';
    // Les lots s'affichent l'un après l'autre côté client : on les met bout à bout.
    room.displayUntil = Math.max(Date.now(), room.displayUntil) + displayMs(events);
    for (const event of events) {
      if (event.type === 'pawn-captured') room.shakenSeat = event.seat;
    }
    this.armTurn(room);
    this.broadcast(room, events);
  }

  /**
   * Nouvelle décision : le compte à rebours repart plein.
   *
   * Seul un changement de l'état de jeu mène ici. La présence des autres
   * (coupure, retour, remplaçant, départ) passe par `refreshTimers`, qui ne
   * touche pas à l'échéance : un réseau qui flanche chez Bob ne doit pas
   * rendre la main éternelle à Alice (constat 2 de l'audit des règles).
   */
  private armTurn(room: Room): void {
    this.clearTimers(room);
    room.turnRemaining = null;
    if (!room.game || room.status !== 'playing') return;
    if (!this.hasAudience(room)) {
      room.turnRemaining = TURN_TIMEOUT_MS;
      return;
    }
    // L'échéance part quand le joueur peut agir : à la fin de l'affichage.
    this.startTurnClock(room, this.displayLeadMs(room) + TURN_TIMEOUT_MS);
    this.scheduleBot(room);
  }

  /** Ce qui reste à afficher du dernier coup, vu du serveur. */
  private displayLeadMs(room: Room): number {
    return Math.max(0, room.displayUntil - Date.now());
  }

  /**
   * La présence a changé : l'échéance en cours est conservée.
   *
   * Plus personne ne regarde : on suspend, en gardant le temps qui restait.
   * Quelqu'un revient : on reprend avec ce temps-là. Le robot, lui, suit le
   * siège : il part si le joueur courant passe en remplacement, s'efface s'il
   * revient.
   */
  private refreshTimers(room: Room): void {
    if (!room.game || room.status !== 'playing') {
      this.clearTimers(room);
      room.turnRemaining = null;
      return;
    }
    if (!this.hasAudience(room)) {
      if (room.turnDeadline !== null) {
        room.turnRemaining = Math.max(0, room.turnDeadline - Date.now());
      }
      this.clearTimers(room);
      return;
    }
    if (room.turnTimer === null) {
      const left = room.turnRemaining ?? TURN_TIMEOUT_MS;
      this.startTurnClock(room, Math.max(left, MIN_RESUME_MS));
      room.turnRemaining = null;
    }
    const automated = this.isAutomated(this.playerAtSeat(room, room.game.current));
    if (!automated && room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (automated && !room.botTimer) this.scheduleBot(room);
  }

  private startTurnClock(room: Room, ms: number): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    room.turnDeadline = Date.now() + ms;
    room.turnTimer = setTimeout(() => this.onTurnTimeout(room), ms);
  }

  private clearTimers(room: Room): void {
    if (room.turnTimer) clearTimeout(room.turnTimer);
    if (room.botTimer) clearTimeout(room.botTimer);
    room.turnTimer = null;
    room.botTimer = null;
    room.turnDeadline = null;
  }

  /**
   * Le joueur n'a pas répondu : son coup est joué d'office.
   *
   * Perdre la main punissait surtout un 6, qui l'aurait fait rejouer, et le
   * remplaçant d'un absent jouait déjà. Le moteur joue le coup du robot, sans
   * écart, et lance le dé au besoin (R94, D15).
   */
  private onTurnTimeout(room: Room): void {
    room.turnTimer = null;
    if (!room.game || room.status !== 'playing') return;
    const seat = room.game.current;
    const player = this.playerAtSeat(room, seat);
    try {
      const step = timeoutTurn(room.game, seat, rng);
      room.game = step.state;
      this.noticeAll(
        room,
        `${player?.name ?? 'Le joueur'} n’a pas joué à temps : coup joué d’office`,
        'info',
      );
      this.afterGameChange(room, step.events);
    } catch (error) {
      // Un dépassement mal placé ne doit jamais faire tomber le serveur.
      console.error('Dépassement de temps ignoré :', error);
    }
  }

  /**
   * Fait jouer le robot dont c'est le tour, après un temps de réflexion. Le
   * robot ne voit que sa propre `GameView` : il ne peut ni tricher, ni
   * réimplémenter une règle (R146, D31).
   */
  private scheduleBot(room: Room): void {
    if (!room.game || room.status !== 'playing') return;
    if (!this.isAutomated(this.playerAtSeat(room, room.game.current))) return;
    room.botTimer = setTimeout(() => this.playBot(room), this.botDelayMs(room));
  }

  /**
   * Le robot attend que les écrans aient fini de raconter le coup précédent,
   * puis réfléchit un temps variable : vite pour lancer, plus longtemps quand
   * il a un vrai choix, un peu plus encore s'il vient de se faire manger.
   */
  private botDelayMs(room: Room): number {
    const forced = forcedBotDelayMs();
    if (forced !== null) return Math.round(forced * (0.8 + Math.random() * 0.4));
    const game = room.game;
    if (!game) return 0;
    const view = viewFor(game, game.current);
    const think = botThinkMs(
      {
        phase: game.phase,
        choices: dedupeEquivalentMoves(view.legalMoves).length,
        shaken: room.shakenSeat === game.current,
      },
      rng,
    );
    return this.displayLeadMs(room) + think;
  }

  private playBot(room: Room): void {
    room.botTimer = null;
    if (!room.game || room.status !== 'playing') return;
    const seat = room.game.current;
    if (!this.isAutomated(this.playerAtSeat(room, seat))) return;
    try {
      // Tempérament lié au nom du robot (Fripon mange, Bijou se protège) ; un
      // remplaçant joue neutre, sans écart : il tient la place d'un humain.
      const player = this.playerAtSeat(room, seat);
      const action = player?.isBot
        ? chooseAction(viewFor(room.game, seat), { rng, style: styleFor(player.name) })
        : chooseAction(viewFor(room.game, seat));
      this.runAction(room, seat, action);
    } catch (error) {
      // Un robot qui bafouille ne doit jamais figer la table : le compte à
      // rebours de la décision prendra le relais.
      console.error('Robot bloqué :', error);
    }
  }

  /**
   * Départ définitif d'un joueur.
   *
   * Au salon, la place se libère et les sièges se resserrent. En partie, elle
   * devient celle d'un robot : abandonner la partie des autres parce que l'un
   * s'en va serait pire que de la finir avec un remplaçant.
   */
  private removePlayer(room: Room, player: ServerPlayer): void {
    this.endStandIn(player);

    if (room.status === 'playing') {
      player.isBot = true;
      player.socketId = null;
      // Le jeton part avec le joueur : la place ne lui appartient plus.
      player.token = randomUUID();
      if (room.hostId === player.id) room.hostId = this.nextHost(room, player);
      this.noticeAll(room, `${player.name} a quitté la table, un robot prend sa place`, 'info');
      this.refreshTimers(room);
      this.broadcast(room, []);
      return;
    }

    room.players = room.players.filter((candidate) => candidate !== player);
    // Une table où il ne reste que des robots n'a plus de raison d'exister.
    if (room.players.every((candidate) => candidate.isBot)) {
      this.destroy(room);
      return;
    }
    if (room.hostId === player.id) room.hostId = this.nextHost(room, player);
    this.reseal(room);
    this.broadcast(room, []);
  }

  /** Successeur de l'hôte qui s'en va : un humain de préférence. */
  private nextHost(room: Room, leaving: ServerPlayer): string {
    const others = room.players.filter((candidate) => candidate !== leaving);
    const human = others.find((candidate) => !candidate.isBot);
    return (human ?? others[0])?.id ?? leaving.id;
  }

  /** Un robot prend la main du joueur déconnecté. */
  private beginStandIn(room: Room, player: ServerPlayer): void {
    player.standInTimer = null;
    if (player.socketId !== null || room.status !== 'playing') return;
    player.standIn = true;
    this.noticeAll(room, `${player.name} est déconnecté, un robot joue à sa place`, 'info');
    this.refreshTimers(room);
    this.broadcast(room, []);
  }

  private endStandIn(player: ServerPlayer): void {
    if (player.standInTimer) clearTimeout(player.standInTimer);
    player.standInTimer = null;
    player.standIn = false;
  }

  /** Un siège piloté par le serveur : robot en titre ou remplaçant. */
  private isAutomated(player: ServerPlayer | undefined): boolean {
    return Boolean(player && (player.isBot || player.standIn));
  }

  /** Au moins un joueur suit la partie depuis un écran. */
  private hasAudience(room: Room): boolean {
    return room.players.some((player) => player.socketId !== null);
  }

  private playerAtSeat(room: Room, seat: number): ServerPlayer | undefined {
    return room.players.find((player) => player.seat === seat);
  }

  private broadcast(room: Room, events: GameEvent[]): void {
    // Point de passage unique de toute mutation : y accrocher l'écriture évite
    // d'avoir à se souvenir de persister dans chacune des onze actions.
    this.store?.put(snapshot(room));

    const view = this.roomView(room);
    // Un seul horodatage pour tout le lot : les clients partagent la même
    // référence de temps, et donc le même compte à rebours.
    const serverNow = Date.now();
    for (const player of room.players) {
      if (!player.socketId) continue;
      const game =
        room.game && player.seat < room.game.playerCount ? viewFor(room.game, player.seat) : null;
      this.emitter.toSocket(player.socketId, { room: view, game, events, serverNow });
    }
  }

  private noticeAll(room: Room, message: string, tone: 'info' | 'error'): void {
    for (const player of room.players) {
      if (player.socketId) this.emitter.notice(player.socketId, message, tone);
    }
  }

  private roomView(room: Room): RoomView {
    const players: PlayerInfo[] = room.players.map((player) => ({
      id: player.id,
      name: player.name,
      seat: player.seat,
      connected: player.isBot || player.standIn || player.socketId !== null,
      isHost: player.id === room.hostId,
      isBot: player.isBot,
      standIn: player.standIn,
    }));
    return {
      code: room.code,
      status: room.status,
      options: room.options,
      hostId: room.hostId,
      minPlayers: this.config.minPlayers,
      maxPlayers: this.config.maxPlayers,
      players,
      turnDeadline: room.turnDeadline,
      turnDurationMs: TURN_TIMEOUT_MS,
    };
  }

  private requireRoom(code: string): Room {
    const room = this.rooms.get(sanitizeCode(code));
    if (!room) throw new RoomError('Aucune table avec ce code');
    return room;
  }

  private requireSession(socketId: string): { room: Room; player: ServerPlayer } {
    const session = this.sessions.get(socketId);
    if (!session) throw new RoomError('Vous n’êtes à aucune table');
    const room = this.rooms.get(session.code);
    if (!room) throw new RoomError('Cette table n’existe plus');
    const player = room.players.find((candidate) => candidate.id === session.playerId);
    if (!player) throw new RoomError('Vous n’êtes plus à cette table');
    return { room, player };
  }

  /** Renvoie `wanted` s'il ne double personne, sinon un nom suffixé. */
  private availableName(room: Room, player: ServerPlayer | null, wanted: string): string {
    const taken = (name: string): boolean =>
      room.players.some((candidate) => candidate !== player && candidate.name === name);
    if (!taken(wanted)) return wanted;
    // Deux joueurs du même nom à la même table, c'est une confusion offerte.
    for (let suffix = 2; suffix <= this.config.maxPlayers + 1; suffix += 1) {
      const candidate = `${wanted.slice(0, MAX_NAME_LENGTH - 2)} ${String(suffix)}`;
      if (!taken(candidate)) return candidate;
    }
    return player?.name ?? wanted;
  }

  private freshCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = '';
      for (let index = 0; index < CODE_LENGTH; index += 1) {
        code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError('Impossible de créer une table pour le moment');
  }

  private destroy(room: Room): void {
    this.clearTimers(room);
    for (const player of room.players) this.endStandIn(player);
    this.rooms.delete(room.code);
    this.store?.drop(room.code);
  }

  private sweep(): void {
    const now = Date.now();
    for (const attempts of [this.creations, this.joins]) {
      for (const [origin, stamps] of attempts) {
        const recent = stamps.filter((at) => now - at < RATE_WINDOW_MS);
        if (recent.length === 0) attempts.delete(origin);
        else attempts.set(origin, recent);
      }
    }
    for (const room of [...this.rooms.values()]) {
      // On recalcule ici plutôt que de se fier au seul chemin de déconnexion :
      // une table peut se vider par des chemins moins évidents.
      if (this.hasAudience(room)) {
        room.emptySince = null;
      } else {
        room.emptySince ??= now;
        if (now - room.emptySince > EMPTY_ROOM_TTL_MS) this.destroy(room);
      }
    }
  }
}
