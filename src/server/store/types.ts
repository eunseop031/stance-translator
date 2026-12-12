import type { Room } from '@/domain/types';

export interface StoredRoom {
  room: Room;
  version: number;
}

export interface RoomStore {
  insert(room: Room): Promise<void>;
  get(id: string): Promise<StoredRoom | null>;
  /** 버전 불일치(또는 없는 방)면 false */
  update(id: string, expectedVersion: number, room: Room): Promise<boolean>;
  remove(id: string): Promise<void>;
  /** 만든 지 24시간 이상 지난 방을 지우고 지운 개수를 돌려준다 */
  removeExpired(now: Date): Promise<number>;
}

export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
