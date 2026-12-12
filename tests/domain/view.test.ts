import { describe, expect, test } from 'vitest';
import type { Draft, Room, Side } from '@/domain/types';
import { viewFor } from '@/domain/view';
import { clarifyingRoom, deliveredRoom, roomInPhase, writingRoomWithStances } from './fixtures';

const secretDraft = (original: string, approved: boolean): Draft => ({
  original,
  translation: {
    text: `번역문(${original.length})`,
    changes: [{ original: `${original}-거친표현`, replacement: '순화', reason: `${original}-이유`, profileBasis: `${original}-근거` }],
  },
  keepPhrases: [`${original}-지킬말`],
  approved,
});

function withSecrets(room: Room): Room {
  const a = room.participants.A;
  if (a.stance) a.stance = secretDraft('A비밀입장', a.stance.approved);
  const c = room.participants.B?.clarification;
  if (c?.supplement) c.supplement = secretDraft('A비밀보충설명', c.supplement.approved);
  return room;
}

function secretsOf(room: Room, side: Side): string[] {
  const p = room.participants[side]!;
  const drafts = [p.stance, room.participants[side === 'A' ? 'B' : 'A']!.clarification?.supplement].filter(
    (d): d is Draft => !!d,
  );
  return drafts.flatMap((d) => [
    d.original,
    ...d.keepPhrases,
    ...d.translation.changes.flatMap((c) => [c.original, c.reason, ...(c.profileBasis ? [c.profileBasis] : [])]),
  ]);
}

const reviewingRoom = () => withSecrets(writingRoomWithStances());
const delivered = () => withSecrets(deliveredRoom());
const clarifying = () => withSecrets(clarifyingRoom('awaiting_sender'));
const supplementReview = () => withSecrets(clarifyingRoom('reviewing'));

describe('viewFor', () => {
  test('partner original, changes and keepPhrases never leak before reveal', () => {
    for (const room of [reviewingRoom(), delivered(), clarifying(), supplementReview()]) {
      const json = JSON.stringify(viewFor(room, 'B'));
      const secrets = secretsOf(room, 'A');
      expect(secrets.length).toBeGreaterThan(0);
      for (const secret of secrets) expect(json).not.toContain(secret);
    }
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
    const prof = roomInPhase('profiling');
    expect(viewFor(prof, 'A').stage).toBe('profile');
    prof.participants.A.profile = { hurtBy: 'a', hearWell: 'b' };
    expect(viewFor(prof, 'A').stage).toBe('waiting_profile');
    expect(viewFor(prof, 'B').partnerStage).toBe('done');
    expect(viewFor(prof, 'A').partnerStage).toBe('profile');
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
    expect(viewFor(delivered(), 'B').sharedWant).toBeNull();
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

  test('revealed exposes partner originals', () => {
    const room = clarifyingRoom('awaiting_sender');
    room.participants.B!.clarification!.status = 'delivered';
    room.participants.B!.clarification!.supplement = secretDraft('A보충원문', true);
    room.phase = 'revealed';
    const forB = viewFor(room, 'B');
    expect(forB.revealed).toEqual({ partnerOriginal: 'A의 글', partnerSupplementOriginal: 'A보충원문' });
    const forA = viewFor(room, 'A');
    expect(forA.revealed).toEqual({ partnerOriginal: 'B의 글', partnerSupplementOriginal: null });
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
    expect(v.myRequest).toEqual({ phrase: 'A의', question: '무슨 뜻이에요?', status: 'declined', supplementText: null });
    expect(viewFor(room, 'A').incoming?.status).toBe('declined');
  });

  test('incoming exposes the sender own draft and blocked flag; canConsent reflects pending clarification', () => {
    const room = supplementReview();
    room.participants.A.blocked = true;
    const v = viewFor(room, 'A');
    expect(v.incoming?.myBlocked).toBe(true);
    expect(v.incoming?.draft?.original).toBe('A비밀보충설명');
    expect(v.reveal.canConsent).toBe(false);
    expect(viewFor(delivered(), 'A').reveal.canConsent).toBe(true);
  });

  test('returned drafts are copies', () => {
    const room = reviewingRoom();
    const v = viewFor(room, 'A');
    v.myDraft!.keepPhrases.push('x');
    v.myDraft!.translation.changes.pop();
    expect(room.participants.A.stance!.keepPhrases).toHaveLength(1);
    expect(room.participants.A.stance!.translation.changes).toHaveLength(1);
  });
});
