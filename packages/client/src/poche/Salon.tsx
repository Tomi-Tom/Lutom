/**
 * Le salon au téléphone : le code en grand, qui est là, combien de temps, et le
 * départ sous le pouce. Le plateau attendra la partie.
 */

import { useState } from 'react';

import type { RoomView } from '@lutom/engine';

import { campOf } from '../anim/tokens.js';
import { CHEVAUX } from '../grenier/sprites.gen.js';
import { addBot, chooseSeat, leaveTable, removeBot, startGame, updateOptions } from '../lib/actions.js';
import { invitationLink } from '../lib/router.js';
import { selectMe, useStore } from '../lib/store.js';
import { previewQuadrants } from '../screens/Lobby.js';
import { Regle } from './Regle.js';
import { vibrer } from './telephone.js';

export function Salon({ room }: { room: RoomView }) {
  const playerId = useStore((state) => state.playerId);
  const connected = useStore((state) => state.connected);
  const pushNotice = useStore((state) => state.pushNotice);
  const [part, setPart] = useState(false);
  const isHost = selectMe({ room, playerId })?.isHost ?? false;
  const count = room.players.length;
  const quadrants = previewQuadrants(count);
  const manque = room.minPlayers - count;

  const inviter = async () => {
    const url = invitationLink(room.code, location.origin);
    try {
      if (typeof navigator.share === 'function') await navigator.share({ title: 'Lutom', text: `Petits chevaux, table ${room.code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        pushNotice('Lien d’invitation copié');
      }
    } catch (erreur) {
      if (!(erreur instanceof DOMException && erreur.name === 'AbortError')) pushNotice(`Partagez le code ${room.code}`);
    }
  };

  return (
    <main className="pl-salon">
      <header className="pl-salon-tete">
        <button type="button" className="pl-bouton-papier" onClick={() => void leaveTable()}>
          Quitter
        </button>
        {!connected && (
          <p className="pl-coupure" role="status">
            Connexion perdue, on réessaie…
          </p>
        )}
      </header>

      <button type="button" className="pl-invitation" onClick={() => void inviter()} aria-label={`Inviter : code ${room.code.split('').join(' ')}`}>
        <span className="pl-code">{room.code}</span>
        <span className="pl-invitation-mots">
          <b>Inviter</b>
          <small>envoyez le lien, ou dictez le code</small>
        </span>
      </button>

      <ul className="pl-places">
        {Array.from({ length: room.maxPlayers }, (_, seat) => {
          const quadrant = quadrants[seat] ?? seat;
          const camp = campOf(quadrant);
          const player = room.players.find((candidate) => candidate.seat === seat);
          return (
            <li key={seat} className="pl-place" data-libre={player === undefined ? 'oui' : 'non'} style={{ ['--camp' as string]: camp.color }}>
              <img src={CHEVAUX[quadrant]?.src} alt="" />
              <span className="pl-place-nom">
                {player?.name ?? 'Libre'}
                <small>
                  {camp.label}
                  {player === undefined
                    ? ''
                    : [player.id === playerId ? 'vous' : '', player.isHost ? 'hôte' : '', player.isBot ? 'robot' : '', !player.connected ? 'absent' : '']
                        .filter((mot) => mot !== '')
                        .map((mot) => `, ${mot}`)
                        .join('')}
                </small>
              </span>
              {player === undefined && (
                <button type="button" onClick={() => void chooseSeat(seat)} aria-label={`S’asseoir chez les ${camp.label.toLowerCase()}s`}>
                  Ici
                </button>
              )}
              {player === undefined && isHost && (
                <button type="button" onClick={() => void addBot(seat)} aria-label="Confier cette place à un robot">
                  Un robot
                </button>
              )}
              {player?.isBot === true && isHost && (
                <button type="button" onClick={() => void removeBot(seat)} aria-label={`Retirer le robot ${player.name}`}>
                  Retirer
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <Regle options={room.options} editable={isHost} onChange={(options) => void updateOptions(options)} />

      <footer className="pl-depart">
        {isHost ? (
          <button
            type="button"
            className="pl-lancer"
            disabled={manque > 0 || part || !connected}
            onClick={() => {
              vibrer(16);
              setPart(true);
              void startGame().finally(() => setPart(false));
            }}
          >
            {manque > 0 ? 'Il manque du monde' : 'Lancer la partie'}
          </button>
        ) : (
          <p className="pl-attente">{manque > 0 ? 'On attend les joueurs.' : 'Tout est prêt : l’hôte lance la partie.'}</p>
        )}
      </footer>
    </main>
  );
}
