import { describe, expect, test } from 'vitest';
import type { Draft, Room, Side, TranslateResult } from '@/domain/types';
import { viewFor } from '@/domain/view';
import { recordQuestionResult, savePendingStance, sendClarification, skipProfile } from '@/domain/transitions';
import { clarifyingRoom, deliveredRoom, roomInPhase, writingRoomWithStances } from './fixtures';

const secretDraft = (original: string, approved: boolean): Draft => ({
  original,
  translation: {
    text: `번역문(${original.length})`,
    changes: [{ original: `${original}-거친표현`, replacement: '순화', reason: `${original}-이유`, profileBasis: `${original}-근거` }],
  },
  approved,
});

function withSecrets(room: Room): Room {
  for (const side of ['A', 'B'] as const) {
    const p = room.participants[side];
    if (p?.stance) p.stance = secretDraft(`${side}비밀입장`, p.stance.approved);
  }
  // 보충 설명은 요청을 받은 쪽(A)이 쓴다.
  const c = room.participants.B?.clarification;
  if (c?.supplement) c.supplement = secretDraft('A비밀보충설명', c.supplement.approved);
  return room;
}

function draftsWrittenBy(room: Room, side: Side): Draft[] {
  const other = room.participants[side === 'A' ? 'B' : 'A'];
  return [room.participants[side]!.stance, other?.clarification?.supplement].filter((d): d is Draft => !!d);
}

/** 어느 단계에서도 절대 보이면 안 되는 값. */
const hiddenDetailsOf = (room: Room, side: Side) =>
  draftsWrittenBy(room, side).flatMap((d) => [
    ...d.translation.changes.flatMap((c) => [c.original, c.reason, ...(c.profileBasis ? [c.profileBasis] : [])]),
  ]);

const secretsOf = (room: Room, side: Side) => [
  ...draftsWrittenBy(room, side).map((d) => d.original),
  ...hiddenDetailsOf(room, side),
];

const reviewingRoom = () => withSecrets(writingRoomWithStances());
const delivered = () => withSecrets(deliveredRoom());
const clarifying = () => withSecrets(clarifyingRoom('awaiting_sender'));
const supplementReview = () => withSecrets(clarifyingRoom('reviewing'));
const supplementDelivered = () => {
  const room = supplementReview();
  room.participants.B!.clarification!.status = 'delivered';
  return room;
};

describe('viewFor', () => {
  test('partner original, changes never leak (both directions)', () => {
    for (const room of [reviewingRoom(), delivered(), clarifying(), supplementReview(), supplementDelivered()]) {
      for (const me of ['A', 'B'] as const) {
        const partner = me === 'A' ? 'B' : 'A';
        const json = JSON.stringify(viewFor(room, me));
        const secrets = secretsOf(room, partner);
        expect(secrets.length).toBeGreaterThan(0);
        for (const secret of secrets) expect(json).not.toContain(secret);
      }
    }
  });

  test('partner originals never appear in any phase, including after supplement delivered', () => {
    const room = supplementDelivered();
    for (const side of ['A', 'B'] as const) {
      const json = JSON.stringify(viewFor(room, side));
      for (const secret of secretsOf(room, side === 'A' ? 'B' : 'A')) expect(json).not.toContain(secret);
    }
    expect(viewFor(room, 'A')).not.toHaveProperty('reveal');
    expect(viewFor(room, 'A')).not.toHaveProperty('revealed');
  });

  test('partner supplement-blocked flag does not change my view', () => {
    const open = delivered();
    const blocked = delivered();
    blocked.participants.A.blocked = true;
    blocked.participants.A.blockedCount = 1;
    expect(viewFor(blocked, 'B')).toEqual(viewFor(open, 'B'));
    const reviewingBlocked = supplementReview();
    reviewingBlocked.participants.A.blocked = true;
    expect(viewFor(reviewingBlocked, 'B')).toEqual(viewFor(supplementReview(), 'B'));
  });

  test('partner blocked looks exactly like partner writing', () => {
    const writing = writingRoomWithStances();
    writing.participants.A.stance = null;
    const blocked = writingRoomWithStances();
    blocked.participants.A.stance = null;
    blocked.participants.A.blocked = true;
    blocked.participants.A.blockedCount = 2;
    expect(viewFor(blocked, 'B')).toEqual(viewFor(writing, 'B'));
    expect(viewFor(blocked, 'A').stage).toBe('blocked');
    expect(viewFor(blocked, 'A').rewritesLeft).toBe(1);
  });

  test('stages follow phase and own state', () => {
    expect(viewFor(roomInPhase('created'), 'A').stage).toBe('waiting_join');
    expect(viewFor(roomInPhase('created'), 'A').partnerStage).toBe('not_joined');
    const w = roomInPhase('writing');
    expect(viewFor(w, 'A').stage).toBe('write');
    const r = writingRoomWithStances();
    expect(viewFor(r, 'A').stage).toBe('review');
    r.participants.A.stance!.approved = true;
    expect(viewFor(r, 'A').stage).toBe('waiting_review');
    expect(viewFor(r, 'B').partnerStage).toBe('done');
    expect(viewFor(r, 'A').partnerStage).toBe('writing');
  });

  test('received is null until delivered, then only text', () => {
    expect(viewFor(writingRoomWithStances(), 'B').received).toBeNull();
    const v = viewFor(delivered(), 'B');
    expect(v.received).toEqual({ text: '번역문(5)' });
    const early = writingRoomWithStances();
    early.sharedWant = '함께 원하는 것';
    expect(viewFor(early, 'B').sharedWant).toBeNull();
    const done = delivered();
    done.sharedWant = '함께 원하는 것';
    expect(viewFor(done, 'B').sharedWant).toBe('함께 원하는 것');
  });

  test('closed view identical for both sides except me', () => {
    const room = delivered();
    room.phase = 'closed';
    room.sharedWant = '함께 원하는 것';
    const { me: _a, ...a } = viewFor(room, 'A');
    const { me: _b, ...b } = viewFor(room, 'B');
    expect(a).toEqual(b);
    expect(a.stage).toBe('closed');
    expect(a.myDraft).toBeNull();
    expect(a.received).toBeNull();
    expect(a.sharedWant).toBeNull();
  });

  test('supplement text reaches requester only after delivered', () => {
    const reviewing = supplementReview();
    expect(viewFor(reviewing, 'B').myRequest?.supplementText).toBeNull();
    expect(JSON.stringify(viewFor(reviewing, 'B'))).not.toContain('번역문(7)');
    reviewing.participants.B!.clarification!.status = 'delivered';
    expect(viewFor(reviewing, 'B').myRequest?.supplementText).toBe('번역문(7)');
  });

  test('declined request shows status declined and no text', () => {
    const room = clarifyingRoom('awaiting_sender');
    room.participants.B!.clarification!.status = 'declined';
    const v = viewFor(room, 'B');
    expect(v.myRequest).toEqual({ phrase: 'A의', question: '번역된 질문', status: 'declined', supplementText: null });
    expect(viewFor(room, 'A').incoming?.status).toBe('declined');
  });

  test('incoming exposes the sender own draft and blocked flag', () => {
    const room = supplementReview();
    room.participants.A.blocked = true;
    const v = viewFor(room, 'A');
    expect(v.incoming?.myBlocked).toBe(true);
    expect(v.incoming?.draft?.original).toBe('A비밀보충설명');
  });

  test('returned drafts are copies', () => {
    const room = reviewingRoom();
    const v = viewFor(room, 'A');
    v.myDraft!.translation.changes.pop();
    expect(room.participants.A.stance!.translation.changes).toHaveLength(1);
  });
});

test('stages: profile → write → waiting_translation, partner stage follows', () => {
  const r = roomInPhase('writing', { profiles: false });
  expect(viewFor(r, 'A').stage).toBe('profile');
  expect(viewFor(r, 'B').partnerStage).toBe('profile');
  const s = skipProfile(r, 'A');
  expect(viewFor(s, 'A').stage).toBe('write');
  expect(viewFor(s, 'B').partnerStage).toBe('writing');
  const p = savePendingStance(s, 'A', '비밀 원문', new Date());
  expect(viewFor(p, 'A')).toMatchObject({ stage: 'waiting_translation', pending: { original: '비밀 원문', failed: false } });
  expect(viewFor(p, 'B').pending).toBeNull();
  expect(JSON.stringify(viewFor(p, 'B'))).not.toContain('비밀 원문');
});

test('drafting question is hidden from the partner; original question is shown to nobody', () => {
  const OKQ: TranslateResult = { safety: 'ok', translation: { text: '번역된 질문', changes: [] } };
  const d = recordQuestionResult(delivered(), 'B', '번역문(5)', '원래 날선 질문', OKQ);
  expect(viewFor(d, 'A').incoming).toBeNull();
  expect(viewFor(d, 'B').myRequest).toEqual({ phrase: '번역문(5)', question: '번역된 질문', status: 'drafting', supplementText: null });
  const sent = sendClarification(d, 'B');
  expect(viewFor(sent, 'A').incoming?.question).toBe('번역된 질문');
  for (const side of ['A', 'B'] as const) {
    expect(JSON.stringify(viewFor(d, side))).not.toContain('원래 날선 질문');
    expect(JSON.stringify(viewFor(sent, side))).not.toContain('원래 날선 질문');
  }
});

test('questionBlocked is shown only while delivered', () => {
  const room = delivered();
  room.participants.B!.questionBlocked = true;
  expect(viewFor(room, 'B').questionBlocked).toBe(true);
  expect(viewFor(room, 'A').questionBlocked).toBe(false);
  expect(viewFor({ ...room, phase: 'closed' }, 'B').questionBlocked).toBe(false);
});
