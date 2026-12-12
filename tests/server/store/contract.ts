import { describe, expect, test } from 'vitest';
import type { Room } from '@/domain/types';
import type { RoomStore } from '@/server/store/types';
import { roomInPhase } from '../../domain/fixtures';

const HOUR = 60 * 60 * 1000;

export function runStoreContract(
  name: string,
  makeStore: () => { store: RoomStore; newId: () => string; cleanup?: () => Promise<void> },
): void {
  describe(`RoomStore 계약: ${name}`, () => {
    const setup = () => {
      const ctx = makeStore();
      const make = (createdAt = new Date().toISOString()): Room => ({
        ...roomInPhase('writing'),
        id: ctx.newId(),
        createdAt,
      });
      return { ...ctx, make };
    };

    test('없는 id는 null', async () => {
      const { store, newId } = setup();
      expect(await store.get(newId())).toBeNull();
    });

    test('insert 후 get은 version 0과 같은 room', async () => {
      const { store, make, cleanup } = setup();
      const room = make();
      try {
        await store.insert(room);
        expect(await store.get(room.id)).toEqual({ room, version: 0 });
      } finally {
        await cleanup?.();
      }
    });

    test('이미 있는 id를 insert하면 던진다', async () => {
      const { store, make, cleanup } = setup();
      const room = make();
      try {
        await store.insert(room);
        await expect(store.insert(room)).rejects.toThrow();
      } finally {
        await cleanup?.();
      }
    });

    test('update는 버전이 맞으면 true, 같은 버전으로 다시 하면 false', async () => {
      const { store, make, cleanup } = setup();
      const room = make();
      try {
        await store.insert(room);
        const next: Room = { ...room, phase: 'closed' };
        expect(await store.update(room.id, 0, next)).toBe(true);
        expect(await store.update(room.id, 0, next)).toBe(false);
        expect(await store.get(room.id)).toEqual({ room: next, version: 1 });
      } finally {
        await cleanup?.();
      }
    });

    test('없는 방 update는 false', async () => {
      const { store, make } = setup();
      expect(await store.update('없는-방', 0, make())).toBe(false);
    });

    test('remove는 방을 지운다', async () => {
      const { store, make, cleanup } = setup();
      const room = make();
      try {
        await store.insert(room);
        await store.remove(room.id);
        expect(await store.get(room.id)).toBeNull();
      } finally {
        await cleanup?.();
      }
    });

    test('removeExpired는 25시간 전 방만 지우고 1시간 전 방은 남긴다', async () => {
      const { store, make, cleanup } = setup();
      const now = new Date();
      const old = make(new Date(now.getTime() - 25 * HOUR).toISOString());
      const fresh = make(new Date(now.getTime() - 1 * HOUR).toISOString());
      try {
        await store.insert(old);
        await store.insert(fresh);
        const removed = await store.removeExpired(now);
        expect(removed).toBeGreaterThanOrEqual(1);
        expect(await store.get(old.id)).toBeNull();
        expect(await store.get(fresh.id)).not.toBeNull();
      } finally {
        await cleanup?.();
      }
    });
  });
}
