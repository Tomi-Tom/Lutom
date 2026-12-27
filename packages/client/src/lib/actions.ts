/** Actions utilisateur : le seul endroit du client qui parle au serveur. */

import type { JoinResult, RoomOptions } from '@lutom/engine';

import { fermerIci, tableLocale } from '../local/index.js';
import { deSecoue } from '../audio/bruitages.js';
import { forgetToken, loadToken, saveName, saveToken } from './identity.js';
import { goHome, goToTable } from './router.js';
import { request } from './socket.js';
import { useStore } from './store.js';

/**
 * Une seule action de jeu à la fois.
 *
 * Sans ce garde-fou, un double clic — ou la barre d'espace maintenue — part
 * deux fois, et la seconde revient en « ce n'est pas à vous de jouer ». Le
 * verrou porte une échéance plutôt qu'un simple drapeau : un drapeau resté
 * bloqué interdirait de jouer pour le reste de la partie, sans rien dire.
 */
const ACTION_LOCK_MS = 8_000;
let busyUntil = 0;

function notify(error: unknown): void {
  const message = error instanceof Error ? error.message : 'Action impossible';
  useStore.getState().pushNotice(message, 'error');
}

/** Exécute une action et signale l'échec au joueur sans casser l'interface. */
async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
  try {
    return await task();
  } catch (error) {
    notify(error);
    return undefined;
  }
}

/** Comme `run`, mais ignore l'appel si une action de jeu est déjà en vol. */
async function runOnce<T>(task: () => Promise<T>): Promise<T | undefined> {
  if (Date.now() < busyUntil) return undefined;
  busyUntil = Date.now() + ACTION_LOCK_MS;
  try {
    return await run(task);
  } finally {
    busyUntil = 0;
  }
}

export async function createTable(
  name: string,
  options: RoomOptions,
): Promise<string | undefined> {
  saveName(name);
  const result = await run(() =>
    request<'room:create', JoinResult>('room:create', { name, options }),
  );
  if (result === undefined) return undefined;
  saveToken(result.code, result.token);
  useStore.getState().setPlayerId(result.playerId);
  goToTable(result.code);
  return result.code;
}

export async function joinTable(code: string, name: string): Promise<string | undefined> {
  saveName(name);
  const normalized = code.trim().toUpperCase();
  const token = loadToken(normalized);
  const result = await run(() =>
    request<'room:join', JoinResult>('room:join', {
      code: normalized,
      name,
      // `token` absent plutôt que `undefined` : le serveur distingue « je
      // reviens » de « j'arrive », et une clé présente à vide brouillerait ça.
      ...(token === undefined ? {} : { token }),
    }),
  );
  if (result === undefined) return undefined;
  saveToken(result.code, result.token);
  useStore.getState().setPlayerId(result.playerId);
  goToTable(result.code);
  return result.code;
}

export const chooseSeat = (seat: number) =>
  run(() => request<'room:seat', null>('room:seat', { seat }));

export const addBot = (seat: number) =>
  run(() => request<'room:add-bot', null>('room:add-bot', { seat }));

export const removeBot = (seat: number) =>
  run(() => request<'room:remove-bot', null>('room:remove-bot', { seat }));

export const updateOptions = (options: RoomOptions) =>
  run(() => request<'room:options', null>('room:options', { options }));

export const startGame = () => run(() => request<'room:start', null>('room:start', {}));

/**
 * Courir seul : une table, trois robots, et la partie lancée — en un clic.
 *
 * C'est le geste que le rapport réclame (« aujourd'hui il faut ouvrir une
 * table, ajouter deux robots et lancer, soit quatre gestes pour jouer tout de
 * suite »). Les quatre appels restent séquentiels et attendent chacun leur
 * accusé : le serveur refuse un robot sur une place qu'il n'a pas encore
 * enregistrée, et lancerait la partie à deux si l'on ne l'attendait pas.
 *
 * Un échec en route s'arrête là où il arrive : `run` a déjà prévenu le
 * joueur, et la table existe — il la trouve au salon plutôt que devant une
 * partie lancée de travers.
 */
export async function courirSeul(name: string, options: RoomOptions): Promise<void> {
  const code = await createTable(name, options);
  if (code === undefined) return;
  for (const seat of [1, 2, 3]) {
    if ((await addBot(seat)) === undefined) return;
  }
  await startGame();
}

/** Une action de la table locale, avec la même forme de promesse que le réseau. */
const ici = async (faire: () => void): Promise<null> => {
  faire();
  return null;
};

export const rematch = () => run(() => request<'room:rematch', null>('room:rematch', {}));

/**
 * Revanche courte : on rejoue tout de suite, dans une formule qu'on finit.
 *
 * `room:rematch` ne prend pas d'options — il ramène la table au salon avec
 * les mêmes joueurs et les mêmes réglages. Plutôt que d'étendre le protocole
 * (le moteur, le serveur et le contrat d'un coup, pour une commodité
 * d'écran), on enchaîne les trois messages qui existent : revenir au salon,
 * y poser la formule, relancer. Chacun attend son accusé, et un échec en
 * route laisse la table au salon — visible, réglable à la main.
 */
export async function revancheCourte(options: RoomOptions): Promise<void> {
  if (tableLocale.enCours) return rejouerIci(options);
  if ((await rematch()) === undefined) return;
  if ((await updateOptions(options)) === undefined) return;
  await startGame();
}

/** Sur un seul téléphone, la revanche part tout de suite : personne à attendre au salon. */
export async function rejouerIci(options?: RoomOptions): Promise<void> {
  await run(() => ici(() => tableLocale.rejouer(options)));
}

/** Lancer le dé. Le serveur seul tire la valeur (R25, D18). */
/** Le dé se secoue tout de suite, au geste ; il sonnera jeté quand la file jouera son jet. */
export const roll = () =>
  runOnce(() => {
    deSecoue();
    if (tableLocale.enCours) return ici(() => tableLocale.jouer({ type: 'roll' }));
    return request<'game:roll', null>('game:roll', {});
  });

/** Déplacer un cheval du nombre exact du dé déjà lancé. */
export const move = (pawn: number) =>
  runOnce(() =>
    tableLocale.enCours
      ? ici(() => tableLocale.jouer({ type: 'move', pawn }))
      : request<'game:move', null>('game:move', { pawn }),
  );

export async function leaveTable(): Promise<void> {
  if (tableLocale.enCours) {
    // La partie reste gardée sur l'appareil : l'accueil propose de la reprendre.
    fermerIci();
    goHome();
    return;
  }
  const code = useStore.getState().room?.code;
  await run(() => request<'room:leave', null>('room:leave', {}));
  // On part volontairement : garder le jeton ferait reprendre la place tout
  // seul au prochain chargement du lien, ce qui n'est pas ce qu'on a demandé.
  if (code !== undefined) forgetToken(code);
  useStore.getState().reset();
  goHome();
}
