import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FRIEND, setup } from './harness';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

test('full exchange: create → join → profiles → stances → approve → clarify → supplement → reveal', async () => {
  const { svc, ai } = setup();
  const stages = async () => [(await svc.view(roomId, tA)).stage, (await svc.view(roomId, tB)).stage];

  const { roomId, token: tA } = await svc.create(FRIEND);
  expect((await svc.view(roomId, tA)).stage).toBe('waiting_join');

  const { token: tB } = await svc.join(roomId);
  expect(await stages()).toEqual(['profile', 'profile']);

  await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: '  무시하는 말 ', hearWell: '천천히 말해 주기' });
  expect(await stages()).toEqual(['waiting_profile', 'profile']);
  await svc.act(roomId, tB, { type: 'submitProfile', hurtBy: '비꼬는 말', hearWell: '구체적으로 말해 주기' });
  expect(await stages()).toEqual(['write', 'write']);

  const afterA = await svc.act(roomId, tA, { type: 'submitStance', text: '  A가 쓴 원문 문장  ' });
  expect(afterA.stage).toBe('review');
  expect(afterA.myDraft?.original).toBe('A가 쓴 원문 문장');
  // A의 번역은 B에게 가므로 받는 사람 프로필은 B 것(앞뒤 공백은 trim된 값)
  expect(ai.calls.translate[0]).toMatchObject({
    original: 'A가 쓴 원문 문장',
    recipientProfile: { hurtBy: '비꼬는 말', hearWell: '구체적으로 말해 주기' },
    relationship: { kind: 'friend', customLabel: null },
    hierarchy: null,
    keepPhrases: [],
    previousTranslation: null,
    clarification: null,
  });
  await svc.act(roomId, tB, { type: 'submitStance', text: 'B가 쓴 원문 문장' });
  expect(ai.calls.translate[1].recipientProfile).toEqual({ hurtBy: '무시하는 말', hearWell: '천천히 말해 주기' });
  expect(await stages()).toEqual(['review', 'review']);

  expect((await svc.act(roomId, tA, { type: 'approve' })).stage).toBe('waiting_review');
  const delivered = await svc.act(roomId, tB, { type: 'approve' });
  expect(delivered.stage).toBe('delivered');
  expect(delivered.sharedWant).toBe('둘 다 서로를 아껴요');
  expect(await stages()).toEqual(['delivered', 'delivered']);

  // 공통점은 승인된 번역문 두 개만 보고, 원문은 받지 않는다
  expect(ai.calls.sharedWant).toEqual([
    { translationFromA: '번역문-1', translationFromB: '번역문-2', relationship: { kind: 'friend', customLabel: null } },
  ]);
  const sentToSharedWant = JSON.stringify(ai.calls.sharedWant);
  expect(sentToSharedWant).not.toContain('A가 쓴 원문 문장');
  expect(sentToSharedWant).not.toContain('B가 쓴 원문 문장');

  // A가 B의 번역문 일부에 대해 "더 얘기해 봐요"
  const asked = await svc.act(roomId, tA, { type: 'requestClarification', phrase: '번역문', question: '무슨 뜻이에요?' });
  expect(asked.myRequest?.status).toBe('awaiting_sender');
  expect((await svc.view(roomId, tB)).incoming?.status).toBe('awaiting_sender');

  const supplemented = await svc.act(roomId, tB, { type: 'submitSupplement', text: 'B의 보충 원문' });
  expect(supplemented.incoming?.status).toBe('reviewing');
  expect(ai.calls.translate[2]).toMatchObject({
    original: 'B의 보충 원문',
    recipientProfile: { hurtBy: '무시하는 말', hearWell: '천천히 말해 주기' },
    clarification: { phrase: '번역문', question: '무슨 뜻이에요?' },
    previousTranslation: null,
    keepPhrases: [],
  });

  await svc.act(roomId, tB, { type: 'approve' });
  const aView = await svc.view(roomId, tA);
  expect(aView.myRequest).toMatchObject({ status: 'delivered', supplementText: '번역문-3' });

  expect((await svc.act(roomId, tA, { type: 'consentReveal' })).stage).toBe('delivered');
  const revealed = await svc.act(roomId, tB, { type: 'consentReveal' });
  expect(revealed.stage).toBe('revealed');
  expect(await stages()).toEqual(['revealed', 'revealed']);
  expect((await svc.view(roomId, tA)).revealed?.partnerOriginal).toBe('B가 쓴 원문 문장');
  expect(ai.calls.sharedWant).toHaveLength(1);
});
