import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { recordStanceResult } from '@/domain/transitions';
import { AiUnavailableError } from '@/lib/ai/types';
import { ServiceError } from '@/server/room-service';
import { createMemoryStore } from '@/server/store/memory';
import type { RoomStore } from '@/server/store/types';
import { FRIEND, deliveredRoom, setup, writingRoom } from './harness';

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function expectServiceError(p: Promise<unknown>, code: ServiceError['code'], status: ServiceError['status']) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ServiceError);
  expect(err).toMatchObject({ code, status });
}

describe('방 만들기·들어오기·조회', () => {
  test('create returns room id and token; partner view starts waiting_join', async () => {
    const { svc } = setup();
    expect(await svc.create(FRIEND)).toEqual({ roomId: 'room-1', token: 'token-1' });
    expect((await svc.view('room-1', 'token-1')).stage).toBe('waiting_join');
  });

  test('invalid create body is invalid_input', async () => {
    const { svc } = setup();
    await expectServiceError(svc.create({ relationship: { kind: 'stranger', customLabel: null }, hierarchy: null }), 'invalid_input', 400);
    await expectServiceError(svc.create(null), 'invalid_input', 400);
    // 도메인 검사(가족은 위계 필요)도 invalid_input
    await expectServiceError(svc.create({ relationship: { kind: 'family', customLabel: null }, hierarchy: null }), 'invalid_input', 400);
  });

  test('create also removes expired rooms and ignores its failure', async () => {
    const { svc, store, clock } = setup();
    const { roomId } = await svc.create(FRIEND);
    clock.now = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000);
    await svc.create(FRIEND);
    expect(await store.get(roomId)).toBeNull();

    vi.spyOn(store, 'removeExpired').mockRejectedValue(new Error('db down'));
    await expect(svc.create(FRIEND)).resolves.toMatchObject({ roomId: 'room-3' });
  });

  test('third join is room_full', async () => {
    const { svc } = setup();
    const { roomId } = await svc.create(FRIEND);
    await svc.join(roomId);
    await expectServiceError(svc.join(roomId), 'room_full', 409);
  });

  test('join to an unknown room is not_found', async () => {
    const { svc } = setup();
    await expectServiceError(svc.join('nope'), 'not_found', 404);
  });

  test('wrong token is forbidden', async () => {
    const { svc } = setup();
    const { roomId } = await svc.create(FRIEND);
    await expectServiceError(svc.view(roomId, 'someone-else'), 'forbidden', 403);
    await expectServiceError(svc.act(roomId, 'someone-else', { type: 'approve' }), 'forbidden', 403);
    // B가 아직 없을 때 빈 토큰도 B로 인정하지 않는다
    await expectServiceError(svc.view(roomId, ''), 'forbidden', 403);
  });

  test('expired room is not_found and removed', async () => {
    const { svc, store, clock } = setup();
    const { roomId, token } = await svc.create(FRIEND);
    clock.now = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000 - 1);
    await expect(svc.view(roomId, token)).resolves.toMatchObject({ stage: 'waiting_join' });
    clock.now = new Date(clock.now.getTime() + 1);
    await expectServiceError(svc.view(roomId, token), 'not_found', 404);
    expect(await store.get(roomId)).toBeNull();
  });

  test('view shows only the side matching the token', async () => {
    const { svc } = setup();
    const { roomId, tA, tB } = await writingRoom(svc);
    expect((await svc.view(roomId, tA)).me).toBe('A');
    expect((await svc.view(roomId, tB)).me).toBe('B');
  });
});

describe('행동', () => {
  test('invalid action body is invalid_input', async () => {
    const { svc } = setup();
    const { roomId, tA } = await writingRoom(svc);
    await expectServiceError(svc.act(roomId, tA, { type: 'dance' }), 'invalid_input', 400);
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance', text: '   ' }), 'invalid_input', 400);
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance', text: 'x'.repeat(1001) }), 'invalid_input', 400);
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance' }), 'invalid_input', 400);
    await expectServiceError(svc.act(roomId, tA, null), 'invalid_input', 400);
  });

  test('act returns 409 invalid_state', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await deliveredRoom(svc);
    const before = ai.calls.translate.length;
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance', text: '또 쓰기' }), 'invalid_state', 409);
    // 사전 검증에서 막혀 AI를 부르지 않는다
    expect(ai.calls.translate).toHaveLength(before);
  });

  test('ai unavailable leaves room unchanged', async () => {
    const { svc, store, ai } = setup();
    const { roomId, tA } = await writingRoom(svc);
    const before = await store.get(roomId);
    ai.translateImpl = async () => {
      throw new AiUnavailableError();
    };
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance', text: '내 입장' }), 'ai_unavailable', 503);
    expect(await store.get(roomId)).toEqual(before);
  });

  test('unexpected AI errors are not reported as ai_unavailable', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await writingRoom(svc);
    ai.translateImpl = async () => {
      throw new TypeError('bug');
    };
    await expect(svc.act(roomId, tA, { type: 'submitStance', text: '내 입장' })).rejects.toBeInstanceOf(TypeError);
  });

  test('third blocked submission closes room for both', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await writingRoom(svc);
    ai.translateImpl = async () => ({ safety: 'blocked', category: 'threat' });

    const first = await svc.act(roomId, tA, { type: 'submitStance', text: '위험한 글' });
    expect(first).toMatchObject({ stage: 'blocked', rewritesLeft: 2 });
    expect((await svc.view(roomId, tB)).stage).toBe('write');
    await svc.act(roomId, tA, { type: 'submitStance', text: '위험한 글' });
    const third = await svc.act(roomId, tA, { type: 'submitStance', text: '위험한 글' });
    expect(third.stage).toBe('closed');
    expect((await svc.view(roomId, tB)).stage).toBe('closed');
  });

  test('concurrent stance submissions both persist', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await writingRoom(svc);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const original = ai.translateImpl;
    ai.translateImpl = async (input) => {
      if (input.original === 'a') await gate; // A의 번역은 B 저장이 끝난 뒤에 돌아온다
      return original(input);
    };
    await Promise.all([
      svc.act(roomId, tA, { type: 'submitStance', text: 'a' }),
      svc.act(roomId, tB, { type: 'submitStance', text: 'b' }).then((v) => {
        release();
        return v;
      }),
    ]);
    expect((await svc.view(roomId, tA)).stage).toBe('review');
    expect((await svc.view(roomId, tB)).stage).toBe('review');
  });

  test('save conflict re-applies the transition without calling AI again', async () => {
    const inner = createMemoryStore();
    let interfered = false;
    const store: RoomStore = {
      ...inner,
      async update(id, version, room) {
        if (!interfered && room.participants.A.stance?.original === 'a') {
          // A의 저장 직전에 B의 입장이 먼저 저장된다
          interfered = true;
          const cur = (await inner.get(id))!;
          const ok = { safety: 'ok' as const, translation: { text: 'B 번역', changes: [] } };
          await inner.update(id, cur.version, recordStanceResult(cur.room, 'B', 'b', [], ok));
        }
        return inner.update(id, version, room);
      },
    };
    const { svc, ai } = setup({ store });
    const { roomId, tA, tB } = await writingRoom(svc);
    const view = await svc.act(roomId, tA, { type: 'submitStance', text: 'a' });
    expect(interfered).toBe(true);
    expect(view.stage).toBe('review');
    expect((await svc.view(roomId, tB)).myDraft?.original).toBe('b');
    expect(ai.calls.translate).toHaveLength(1);
  });

  test('gives up with invalid_state after 3 conflicting saves', async () => {
    const inner = createMemoryStore();
    let fail = false;
    const updates = vi.fn();
    const store: RoomStore = {
      ...inner,
      async update(id, version, room) {
        if (fail) {
          updates();
          return false;
        }
        return inner.update(id, version, room);
      },
    };
    const { svc, ai } = setup({ store });
    const { roomId, tA } = await writingRoom(svc);
    fail = true;
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance', text: 'a' }), 'invalid_state', 409);
    expect(updates).toHaveBeenCalledTimes(3);
    expect(ai.calls.translate).toHaveLength(1);
  });

  test('stance translate input uses recipient profile and sender-relative hierarchy', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await writingRoom(svc, {
      relationship: { kind: 'coworker', customLabel: null },
      hierarchy: 'A_senior',
    });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 글' });
    await svc.act(roomId, tB, { type: 'submitStance', text: 'B 글' });
    expect(ai.calls.translate[0]).toMatchObject({
      hierarchy: 'sender_senior',
      recipientProfile: { hurtBy: 'B가 상처받는 말', hearWell: 'B가 잘 듣는 말' },
      relationship: { kind: 'coworker', customLabel: null },
    });
    expect(ai.calls.translate[1]).toMatchObject({
      hierarchy: 'recipient_senior',
      recipientProfile: { hurtBy: 'A가 상처받는 말', hearWell: 'A가 잘 듣는 말' },
    });
  });

  test('retranslate passes keep phrases and previous translation', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await writingRoom(svc);
    await svc.act(roomId, tA, { type: 'submitStance', text: '너는 늘 늦어. 나는 서운해' });

    const once = await svc.act(roomId, tA, { type: 'retranslate', keepPhrase: '서운해' });
    expect(ai.calls.translate[1]).toMatchObject({
      original: '너는 늘 늦어. 나는 서운해',
      keepPhrases: ['서운해'],
      previousTranslation: '번역문-1',
      clarification: null,
    });
    expect(once.myDraft).toMatchObject({ keepPhrases: ['서운해'], translation: { text: '번역문-2' } });

    await svc.act(roomId, tA, { type: 'retranslate', keepPhrase: '늘 늦어' });
    await svc.act(roomId, tA, { type: 'retranslate', keepPhrase: '서운해' });
    const plain = await svc.act(roomId, tA, { type: 'retranslate' });
    expect(ai.calls.translate[2]).toMatchObject({ keepPhrases: ['서운해', '늘 늦어'], previousTranslation: '번역문-2' });
    expect(ai.calls.translate[3].keepPhrases).toEqual(['서운해', '늘 늦어']);
    expect(ai.calls.translate[4]).toMatchObject({ keepPhrases: ['서운해', '늘 늦어'], previousTranslation: '번역문-4' });
    expect(plain.myDraft?.keepPhrases).toEqual(['서운해', '늘 늦어']);
  });

  test('retranslate of a supplement under review goes to the supplement', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await deliveredRoom(svc);
    await svc.act(roomId, tA, { type: 'requestClarification', phrase: '번역문', question: '왜요?' });
    await svc.act(roomId, tB, { type: 'submitSupplement', text: '사실은 피곤했어' });
    const view = await svc.act(roomId, tB, { type: 'retranslate', keepPhrase: '피곤했어' });
    expect(ai.calls.translate.at(-1)).toMatchObject({
      original: '사실은 피곤했어',
      keepPhrases: ['피곤했어'],
      previousTranslation: '번역문-3',
      clarification: { phrase: '번역문', question: '왜요?' },
    });
    expect(view.incoming?.draft).toMatchObject({ keepPhrases: ['피곤했어'], translation: { text: '번역문-4' } });
  });

  test('keepPhrase not in original is invalid_input', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await writingRoom(svc);
    await svc.act(roomId, tA, { type: 'submitStance', text: '나는 서운해' });
    await expectServiceError(svc.act(roomId, tA, { type: 'retranslate', keepPhrase: '화나' }), 'invalid_input', 400);
    expect(ai.calls.translate).toHaveLength(1);
  });

  test('retranslate without a draft is invalid_state', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await writingRoom(svc);
    await expectServiceError(svc.act(roomId, tA, { type: 'retranslate' }), 'invalid_state', 409);
    expect(ai.calls.translate).toHaveLength(0);
  });

  test('declining a clarification reaches the receiver', async () => {
    const { svc } = setup();
    const { roomId, tA, tB } = await deliveredRoom(svc);
    await svc.act(roomId, tA, { type: 'requestClarification', phrase: '번역문', question: '왜요?' });
    await svc.act(roomId, tB, { type: 'declineClarification' });
    expect((await svc.view(roomId, tA)).myRequest?.status).toBe('declined');
  });

  test('notify is called after each successful save and its failure is swallowed', async () => {
    const { svc, notify } = setup();
    const { roomId, token: tA } = await svc.create(FRIEND);
    expect(notify).toHaveBeenLastCalledWith(roomId);
    const { token: tB } = await svc.join(roomId);
    await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: 'a', hearWell: 'b' });
    expect(notify).toHaveBeenCalledTimes(3);

    // 실패한 행동 뒤에는 알리지 않는다
    await expectServiceError(svc.act(roomId, tA, { type: 'approve' }), 'invalid_state', 409);
    await expectServiceError(svc.act(roomId, tA, { type: 'nope' }), 'invalid_input', 400);
    expect(notify).toHaveBeenCalledTimes(3);

    notify.mockRejectedValue(new Error('realtime down'));
    const view = await svc.act(roomId, tB, { type: 'submitProfile', hurtBy: 'c', hearWell: 'd' });
    expect(view.stage).toBe('write');
    expect(notify).toHaveBeenCalledTimes(4);
    expect(consoleError).toHaveBeenCalled();
  });

  test('approve that delivers saves sharedWant and notifies again', async () => {
    const { svc, notify } = setup();
    const { roomId, tA, tB } = await writingRoom(svc);
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A' });
    await svc.act(roomId, tB, { type: 'submitStance', text: 'B' });
    await svc.act(roomId, tA, { type: 'approve' });
    notify.mockClear();
    const view = await svc.act(roomId, tB, { type: 'approve' });
    expect(view.sharedWant).toBe('둘 다 서로를 아껴요');
    expect((await svc.view(roomId, tA)).sharedWant).toBe('둘 다 서로를 아껴요');
    expect(notify).toHaveBeenCalledTimes(2);
  });

  test('concurrent approvals deliver once and call sharedWant exactly once', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await writingRoom(svc);
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A' });
    await svc.act(roomId, tB, { type: 'submitStance', text: 'B' });
    await Promise.all([svc.act(roomId, tA, { type: 'approve' }), svc.act(roomId, tB, { type: 'approve' })]);
    const a = await svc.view(roomId, tA);
    const b = await svc.view(roomId, tB);
    expect([a.stage, b.stage]).toEqual(['delivered', 'delivered']);
    expect(a.sharedWant).toBe('둘 다 서로를 아껴요');
    expect(ai.calls.sharedWant).toHaveLength(1);
  });

  test('sharedWant failure still delivers', async () => {
    const { svc, ai } = setup();
    ai.sharedWantImpl = async () => {
      throw new AiUnavailableError();
    };
    const { roomId, tA, tB } = await deliveredRoom(svc);
    const a = await svc.view(roomId, tA);
    const b = await svc.view(roomId, tB);
    expect([a.stage, b.stage]).toEqual(['delivered', 'delivered']);
    expect(a.sharedWant).toBeNull();
    expect(b.sharedWant).toBeNull();
    expect(ai.calls.sharedWant).toHaveLength(1);
  });
});
