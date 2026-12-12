import type { Room } from '@/domain/types';
import { ROOM_TTL_MS } from '@/domain/transitions';
import type { RoomStore, StoredRoom } from './types';

export function createMemoryStore(): RoomStore {
  const rooms = new Map<string, StoredRoom>();
  return {
    async insert(room: Room) {
      if (rooms.has(room.id)) throw new Error(`이미 있는 방 id: ${room.id}`);
      rooms.set(room.id, { room: structuredClone(room), version: 0 });
    },
    async get(id) {
      const found = rooms.get(id);
      return found ? structuredClone(found) : null;
    },
    async update(id, expectedVersion, room) {
      const found = rooms.get(id);
      if (!found || found.version !== expectedVersion) return false;
      rooms.set(id, { room: structuredClone(room), version: expectedVersion + 1 });
      return true;
    },
    async remove(id) {
      rooms.delete(id);
    },
    async removeExpired(now) {
      const cutoff = now.getTime() - ROOM_TTL_MS;
      let count = 0;
      for (const [id, { room }] of rooms) {
        if (new Date(room.createdAt).getTime() <= cutoff) {
          rooms.delete(id);
          count++;
        }
      }
      return count;
    },
  };
}
