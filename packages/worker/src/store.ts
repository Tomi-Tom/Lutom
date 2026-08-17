/**
 * Le magasin de tables, adossé au stockage d'un Durable Object.
 *
 * Il répond au constat de l'audit : les tables de Lutom vivaient dans une
 * `Map`, et disparaissaient au moindre redéploiement — une partie à quatre
 * s'évaporait sans un mot pour les joueurs. Le stockage de l'objet vit à côté
 * de l'état, sans service tiers ni palier gratuit à surveiller.
 *
 * Un Durable Object est **monofilaire** : deux écritures ne peuvent pas s'y
 * croiser, et il n'y a donc rien à arbitrer entre elles. C'est ce qui autorise
 * un contrat d'écriture sans promesse, et donc un gestionnaire de tables resté
 * synchrone de bout en bout.
 */

import type { PersistedRoom, RoomStore } from '@lutom/server';

const ROOM_PREFIX = 'room:';

export class DurableRoomStore implements RoomStore {
  constructor(private readonly storage: DurableObjectStorage) {}

  async loadAll(): Promise<PersistedRoom[]> {
    const found = await this.storage.list<PersistedRoom>({ prefix: ROOM_PREFIX });
    return [...found.values()];
  }

  put(room: PersistedRoom): void {
    // Sans attendre : l'appelant est synchrone, et la porte de sortie du
    // Durable Object retient de toute façon la réponse jusqu'à ce que
    // l'écriture soit acquittée. Une erreur reste tracée plutôt que perdue.
    void this.storage.put(ROOM_PREFIX + room.code, room).catch((error: unknown) => {
      console.error('Table non enregistrée', room.code, error);
    });
  }

  drop(code: string): void {
    void this.storage.delete(ROOM_PREFIX + code).catch((error: unknown) => {
      console.error('Table non effacée', code, error);
    });
  }
}
