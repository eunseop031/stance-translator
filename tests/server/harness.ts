import { vi } from 'vitest';
import type { TranslateResult } from '@/domain/types';
import type { AiClient, SharedWantInput, TranslateInput } from '@/lib/ai/types';
import { createRoomService } from '@/server/room-service';
import { createMemoryStore } from '@/server/store/memory';
import type { RoomStore } from '@/server/store/types';

export const START = new Date('2026-12-12T00:00:00.000Z');

/** 입력을 기록하고 정해진 결과를 돌려주는 가짜 AI. 동작은 테스트에서 바꿔 끼운다. */
export function fakeAi() {
  let n = 0;
  const calls = { translate: [] as TranslateInput[], sharedWant: [] as SharedWantInput[] };
  const fake = {
    calls,
    translateImpl: (async () => ({
      safety: 'ok',
      translation: { text: `번역문-${++n}`, changes: [] },
    })) as (input: TranslateInput) => Promise<TranslateResult>,
    sharedWantImpl: (async () => '둘 다 서로를 아껴요') as (input: SharedWantInput) => Promise<string>,
    client: {
      translate: async (input) => {
        calls.translate.push(structuredClone(input));
        return fake.translateImpl(input);
      },
      sharedWant: async (input) => {
        calls.sharedWant.push(structuredClone(input));
        return fake.sharedWantImpl(input);
      },
    } as AiClient,
  };
  return fake;
}

export function setup(opts: { store?: RoomStore } = {}) {
  const store = opts.store ?? createMemoryStore();
  const ai = fakeAi();
  const clock = { now: new Date(START) };
  const notify = vi.fn<(roomId: string) => Promise<void>>(async () => {});
  const queue: (() => Promise<void>)[] = [];
  let ids = 0;
  let tokens = 0;
  const svc = createRoomService({
    store,
    ai: ai.client,
    notify,
    defer: (t) => {
      queue.push(t);
    },
    now: () => new Date(clock.now),
    newId: () => `room-${++ids}`,
    newToken: () => `token-${++tokens}`,
  });
  const flush = async () => {
    while (queue.length) await queue.shift()!();
  };
  return { svc, store, ai, clock, notify, flush };
}

export const FRIEND = { relationship: { kind: 'friend', customLabel: null }, hierarchy: null };

type Svc = ReturnType<typeof setup>['svc'];

/** 방을 만들고 B가 들어와 둘 다 프로필을 낸 writing 상태까지 진행한다. */
export async function writingRoom(svc: Svc, create: unknown = FRIEND) {
  const { roomId, token: tA } = await svc.create(create);
  const { token: tB } = await svc.join(roomId);
  await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: 'A가 상처받는 말', hearWell: 'A가 잘 듣는 말' });
  await svc.act(roomId, tB, { type: 'submitProfile', hurtBy: 'B가 상처받는 말', hearWell: 'B가 잘 듣는 말' });
  return { roomId, tA, tB };
}

/** 두 입장이 승인되어 delivered가 된 방. */
export async function deliveredRoom(svc: Svc) {
  const r = await writingRoom(svc);
  await svc.act(r.roomId, r.tA, { type: 'submitStance', text: 'A의 원문' });
  await svc.act(r.roomId, r.tB, { type: 'submitStance', text: 'B의 원문' });
  await svc.act(r.roomId, r.tA, { type: 'approve' });
  await svc.act(r.roomId, r.tB, { type: 'approve' });
  return r;
}

/** 질문 초안을 만들고 바로 보낸다. */
export async function askAndSend(svc: Svc, roomId: string, token: string, phrase: string, question: string) {
  await svc.act(roomId, token, { type: 'draftClarification', phrase, question });
  return svc.act(roomId, token, { type: 'sendClarification' });
}
