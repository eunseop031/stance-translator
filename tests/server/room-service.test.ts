import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { recordStanceResult } from '@/domain/transitions';
import { AiUnavailableError } from '@/lib/ai/types';
import { ServiceError } from '@/server/room-service';
import { createMemoryStore } from '@/server/store/memory';
import type { RoomStore } from '@/server/store/types';
import { FRIEND, askAndSend, deliveredRoom, setup, writingRoom } from './harness';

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

  test('create does not notify and cleans expired rooms only after the response', async () => {
    const { svc, store, clock, notify, flush } = setup();
    const { roomId } = await svc.create(FRIEND);
    clock.now = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000);
    await svc.create(FRIEND);
    expect(await store.get(roomId)).not.toBeNull();
    await flush();
    expect(await store.get(roomId)).toBeNull();
    expect(notify).not.toHaveBeenCalled();

    vi.spyOn(store, 'removeExpired').mockRejectedValue(new Error('db down'));
    await expect(svc.create(FRIEND)).resolves.toMatchObject({ roomId: 'room-3' });
    await expect(flush()).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalled();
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
          await inner.update(id, cur.version, recordStanceResult(cur.room, 'B', 'b', ok));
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

  test('retranslate sends previous translation and ignores a legacy keepPhrase field', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await writingRoom(svc);
    await svc.act(roomId, tA, { type: 'submitStance', text: '늘 늦어서 서운해' });
    const view = await svc.act(roomId, tA, { type: 'retranslate', keepPhrase: '서운해' });
    expect(ai.calls.translate[1]).toMatchObject({ original: '늘 늦어서 서운해', previousTranslation: '번역문-1' });
    expect(ai.calls.translate[1]).not.toHaveProperty('keepPhrases');
    expect(view.myDraft).toEqual({ original: '늘 늦어서 서운해', translation: { text: '번역문-2', changes: [] }, approved: false });
  });

  test('retranslate of a supplement under review goes to the supplement', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await deliveredRoom(svc);
    await askAndSend(svc, roomId, tA, '번역문', '왜요?'); // 질문 번역 = 번역문-3
    await svc.act(roomId, tB, { type: 'submitSupplement', text: '사실은 피곤했어' });
    const view = await svc.act(roomId, tB, { type: 'retranslate' });
    expect(ai.calls.translate.at(-1)).toMatchObject({
      original: '사실은 피곤했어',
      previousTranslation: '번역문-4',
      clarification: { phrase: '번역문', question: '번역문-3' },
    });
    expect(view.incoming?.draft).toMatchObject({ translation: { text: '번역문-5' } });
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
    await askAndSend(svc, roomId, tA, '번역문', '왜요?');
    await svc.act(roomId, tB, { type: 'declineClarification' });
    expect((await svc.view(roomId, tA)).myRequest?.status).toBe('declined');
  });

  test('notify runs after the response for each successful save; failures are swallowed', async () => {
    const { svc, notify, flush } = setup();
    const { roomId, token: tA } = await svc.create(FRIEND);
    await svc.join(roomId);
    expect(notify).not.toHaveBeenCalled();
    await flush();
    expect(notify).toHaveBeenCalledTimes(1);
    await expectServiceError(svc.act(roomId, tA, { type: 'approve' }), 'invalid_state', 409);
    await flush();
    expect(notify).toHaveBeenCalledTimes(1);
    notify.mockRejectedValue(new Error('realtime down'));
    await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: 'a', hearWell: 'b' });
    await expect(flush()).resolves.toBeUndefined();
    expect(notify).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalled();
  });

  test('approve that delivers saves sharedWant and notifies again', async () => {
    const { svc, notify, flush } = setup();
    const { roomId, tA, tB } = await writingRoom(svc);
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A' });
    await svc.act(roomId, tB, { type: 'submitStance', text: 'B' });
    await svc.act(roomId, tA, { type: 'approve' });
    await flush();
    notify.mockClear();
    const view = await svc.act(roomId, tB, { type: 'approve' });
    expect(view.sharedWant).toBe('둘 다 서로를 아껴요');
    expect((await svc.view(roomId, tA)).sharedWant).toBe('둘 다 서로를 아껴요');
    await flush();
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

type Svc = ReturnType<typeof setup>['svc'];

describe('상대 프로필을 기다리지 않고 쓰기', () => {
  async function joined(svc: Svc) {
    const { roomId, token: tA } = await svc.create(FRIEND);
    const { token: tB } = await svc.join(roomId);
    return { roomId, tA, tB };
  }

  test('stance before partner profile waits, then translates after partner profile', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    expect((await svc.view(roomId, tA)).stage).toBe('profile');
    await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: 'a', hearWell: 'b' });
    const waiting = await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    expect(waiting.stage).toBe('waiting_translation');
    expect(ai.calls.translate).toHaveLength(0);

    await svc.act(roomId, tB, { type: 'submitProfile', hurtBy: 'B상처', hearWell: 'B잘들림' });
    expect((await svc.view(roomId, tA)).stage).toBe('waiting_translation');
    await flush();
    expect(ai.calls.translate).toHaveLength(1);
    expect(ai.calls.translate[0]).toMatchObject({
      original: 'A 원문',
      recipientProfile: { hurtBy: 'B상처', hearWell: 'B잘들림' },
    });
    expect((await svc.view(roomId, tA)).stage).toBe('review');
  });

  test('skipped partner gets a translation without profile', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'skipProfile' });
    const v = await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    expect(v.stage).toBe('review');
    expect(ai.calls.translate[0].recipientProfile).toBeNull();
    await flush();
  });

  test('pending saved after partner decided still gets translated', async () => {
    const { svc, store, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    const stale = await store.get(roomId);
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    vi.spyOn(store, 'get').mockResolvedValueOnce(stale);
    expect((await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' })).stage).toBe('waiting_translation');
    await flush();
    expect(ai.calls.translate).toHaveLength(1);
    expect((await svc.view(roomId, tA)).stage).toBe('review');
  });

  test('deferred translation failure marks pending failed and retry translates', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    ai.translateImpl = async () => {
      throw new AiUnavailableError();
    };
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    expect((await svc.view(roomId, tA)).pending).toEqual({ original: 'A 원문', failed: true });
    ai.translateImpl = async () => ({ safety: 'ok', translation: { text: '번역', changes: [] } });
    const v = await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    expect(v).toMatchObject({ stage: 'review', pending: null });
  });

  test('blocked deferred translation counts toward closing', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: '위협' });
    ai.translateImpl = async () => ({ safety: 'blocked', category: 'threat' });
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    expect(await svc.view(roomId, tA)).toMatchObject({ stage: 'blocked', rewritesLeft: 2 });
  });

  test('deferred translation sends null profile when partner skipped', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    expect(ai.calls.translate[0].recipientProfile).toBeNull();
  });

  test('save failure after deferred translation marks pending failed', async () => {
    const { svc, store, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    await svc.act(roomId, tB, { type: 'skipProfile' });
    vi.spyOn(store, 'update')
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    await flush();
    expect((await svc.view(roomId, tA)).pending).toEqual({ original: 'A 원문', failed: true });
    expect(consoleError).toHaveBeenCalled();
  });

  test('transient load failure at the start of the deferred task marks pending failed', async () => {
    const { svc, store, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    await svc.act(roomId, tB, { type: 'skipProfile' });
    vi.spyOn(store, 'get').mockRejectedValueOnce(new Error('transient'));
    await flush();
    expect((await svc.view(roomId, tA)).pending).toEqual({ original: 'A 원문', failed: true });
    expect(consoleError).toHaveBeenCalled();
  });

  test('failing failure-save after AI unavailable is logged', async () => {
    const { svc, ai, store, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    ai.translateImpl = async () => {
      throw new AiUnavailableError();
    };
    await svc.act(roomId, tB, { type: 'skipProfile' });
    vi.spyOn(store, 'update').mockRejectedValue(new Error('db down'));
    consoleError.mockClear();
    await flush();
    expect(consoleError).toHaveBeenCalled();
    const logged = consoleError.mock.calls.map((c: unknown[]) => c.map(String).join(' ')).join('\n');
    expect(logged).toContain('실패 표시');
  });

  test('resubmit within 60s of a stuck pending is rejected, after 60s it translates', async () => {
    for (const [ms, ok] of [[30_000, false], [61_000, true]] as const) {
      const { svc, ai, clock } = setup();
      const { roomId, tA, tB } = await joined(svc);
      await svc.act(roomId, tA, { type: 'skipProfile' });
      await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
      await svc.act(roomId, tB, { type: 'skipProfile' }); // 번역은 flush하지 않아 멈춘 상태
      clock.now = new Date(clock.now.getTime() + ms);
      const retry = svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
      if (!ok) {
        await expectServiceError(retry, 'invalid_state', 409);
        expect(ai.calls.translate).toHaveLength(0);
      } else {
        expect(await retry).toMatchObject({ stage: 'review', pending: null });
        expect(ai.calls.translate).toHaveLength(1);
      }
    }
  });

  test('second stance while deferred translation is pending is rejected', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await expectServiceError(svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' }), 'invalid_state', 409);
    expect(ai.calls.translate).toHaveLength(0);
    await flush();
    expect(ai.calls.translate).toHaveLength(1);
  });
});

describe('question drafting', () => {
  test('question is translated for the original writer and sent only after confirm', async () => {
    const { svc, ai } = setup();
    const { roomId, tA, tB } = await deliveredRoom(svc);
    ai.translateImpl = async () => ({ safety: 'ok', translation: { text: '번역된 질문', changes: [] } });
    const drafted = await svc.act(roomId, tA, { type: 'draftClarification', phrase: '번역문-2', question: '뭔 소리야' });
    expect(ai.calls.translate.at(-1)).toMatchObject({
      original: '뭔 소리야',
      questionAbout: '번역문-2',
      clarification: null,
      recipientProfile: { hurtBy: 'B가 상처받는 말', hearWell: 'B가 잘 듣는 말' },
    });
    expect(drafted.myRequest).toMatchObject({ status: 'drafting', question: '번역된 질문' });
    expect((await svc.view(roomId, tB)).incoming).toBeNull();
    expect(JSON.stringify(await svc.view(roomId, tB))).not.toContain('뭔 소리야');

    const sent = await svc.act(roomId, tA, { type: 'sendClarification' });
    expect(sent.myRequest?.status).toBe('awaiting_sender');
    const bView = await svc.view(roomId, tB);
    expect(bView.incoming?.question).toBe('번역된 질문');
    expect(JSON.stringify(bView)).not.toContain('뭔 소리야');

    ai.translateImpl = async () => ({ safety: 'ok', translation: { text: '보충 번역', changes: [] } });
    await svc.act(roomId, tB, { type: 'submitSupplement', text: '보충 원문' });
    expect(ai.calls.translate.at(-1)?.clarification).toEqual({ phrase: '번역문-2', question: '번역된 질문' });
  });

  test('discard returns to no request; AI is not called for invalid phrase', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await deliveredRoom(svc);
    await svc.act(roomId, tA, { type: 'draftClarification', phrase: '번역문-2', question: 'q' });
    expect((await svc.act(roomId, tA, { type: 'discardClarification' })).myRequest).toBeNull();
    const calls = ai.calls.translate.length;
    await expectServiceError(svc.act(roomId, tA, { type: 'draftClarification', phrase: '없는 문장', question: 'q' }), 'invalid_input', 400);
    expect(ai.calls.translate).toHaveLength(calls);
  });

  test('blocked question shows questionBlocked and counts', async () => {
    const { svc, ai } = setup();
    const { roomId, tA } = await deliveredRoom(svc);
    ai.translateImpl = async () => ({ safety: 'blocked', category: 'threat' });
    const v = await svc.act(roomId, tA, { type: 'draftClarification', phrase: '번역문-2', question: '위협' });
    expect(v).toMatchObject({ questionBlocked: true, myRequest: null, rewritesLeft: 2, stage: 'delivered' });
  });

  test('draftClarification accepts a 1000-char sentence and rejects 1001', async () => {
    const { svc, ai } = setup();
    const long = `${'가'.repeat(999)}.`; // 1000자
    let n = 0;
    ai.translateImpl = async () => ({ safety: 'ok', translation: { text: ++n === 2 ? `${long}가` : `번역문-${n}`, changes: [] } });
    const { roomId, tA } = await deliveredRoom(svc); // B의 번역문 = long + '가' (1001자)
    await expectServiceError(svc.act(roomId, tA, { type: 'draftClarification', phrase: `${long}가`, question: 'q' }), 'invalid_input', 400);
    const v = await svc.act(roomId, tA, { type: 'draftClarification', phrase: long, question: 'q' });
    expect(v.myRequest?.status).toBe('drafting');
  });
});
