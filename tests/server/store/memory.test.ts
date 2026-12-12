import { describe, expect, test } from 'vitest';
import { createMemoryStore } from '@/server/store/memory';
import { roomInPhase } from '../../domain/fixtures';
import { runStoreContract } from './contract';

let n = 0;
runStoreContract('memory', () => ({ store: createMemoryStore(), newId: () => `m${++n}` }));

describe('memory store 격리', () => {
  test('insert 후 원본을 바꿔도, get 결과를 바꿔도 저장본은 그대로', async () => {
    const store = createMemoryStore();
    const room = roomInPhase('writing');
    await store.insert(room);
    room.sharedWant = '바깥 변경';
    const got = await store.get(room.id);
    got!.room.sharedWant = '반환값 변경';
    expect((await store.get(room.id))!.room.sharedWant).toBeNull();
  });

  test('update 입력을 나중에 바꿔도 저장본은 그대로', async () => {
    const store = createMemoryStore();
    const room = roomInPhase('writing');
    await store.insert(room);
    const next = { ...room, sharedWant: '새 값' };
    await store.update(room.id, 0, next);
    next.sharedWant = '변경됨';
    expect((await store.get(room.id))!.room.sharedWant).toBe('새 값');
  });

  test('정확히 24시간 된 방도 만료로 지운다', async () => {
    const store = createMemoryStore();
    const room = roomInPhase('writing');
    await store.insert(room);
    const now = new Date(new Date(room.createdAt).getTime() + 24 * 60 * 60 * 1000);
    expect(await store.removeExpired(now)).toBe(1);
  });
});
