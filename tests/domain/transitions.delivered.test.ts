import { describe, expect, test } from 'vitest';
import { DomainError } from '@/domain/errors';
import {
  approveDraft,
  consentReveal,
  currentDraftOf,
  declineClarification,
  isExpired,
  recordSupplementResult,
  requestClarification,
  setSharedWant,
} from '@/domain/transitions';
import type { TranslateResult } from '@/domain/types';
import { clarifyingRoom, deliveredRoom, roomInPhase } from './fixtures';

const ok: TranslateResult = { safety: 'ok', translation: { text: '번역:보충', changes: [] } };
const blocked: TranslateResult = { safety: 'blocked', category: 'threat' };
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as DomainError).code;
  }
  return undefined;
};

describe('requestClarification', () => {
  test('phrase must come from partner translation', () => {
    expect(code(() => requestClarification(deliveredRoom(), 'B', '없는 구절', '왜요?'))).toBe('invalid_input');
    expect(code(() => requestClarification(deliveredRoom(), 'B', '번역:B의', '왜요?'))).toBe('invalid_input');
    expect(code(() => requestClarification(deliveredRoom(), 'B', '', '왜요?'))).toBe('invalid_input');
    expect(code(() => requestClarification(deliveredRoom(), 'B', 'A의', ' '))).toBe('invalid_input');
  });
  test('stores awaiting_sender clarification on receiver', () => {
    const r = requestClarification(deliveredRoom(), 'B', 'A의', '왜요?');
    expect(r.participants.B!.clarification).toEqual({
      phrase: 'A의',
      question: '왜요?',
      status: 'awaiting_sender',
      supplement: null,
    });
  });
  test('resets both reveal consents', () => {
    const consented = consentReveal(deliveredRoom(), 'A');
    expect(consented.participants.A.revealConsent).toBe(true);
    const r = requestClarification(consented, 'B', 'A의', '왜요?');
    expect(r.participants.A.revealConsent).toBe(false);
    expect(r.participants.B!.revealConsent).toBe(false);
  });
  test('clarification only once per receiver', () => {
    const r = requestClarification(deliveredRoom(), 'B', 'A의', '왜요?');
    expect(code(() => requestClarification(r, 'B', 'A의', '또?'))).toBe('invalid_state');
  });
  test('requires delivered phase', () => {
    expect(code(() => requestClarification(roomInPhase('writing'), 'B', 'A의', '?'))).toBe('invalid_state');
  });
});

describe('recordSupplementResult', () => {
  test('supplement ok → reviewing, approve → delivered', () => {
    const r = recordSupplementResult(clarifyingRoom(), 'A', 'A의 보충', ['x'], ok);
    const c = r.participants.B!.clarification!;
    expect(c.status).toBe('reviewing');
    expect(c.supplement).toMatchObject({ original: 'A의 보충', keepPhrases: ['x'], approved: false });
    expect(currentDraftOf(r, 'A')).toBe(c.supplement);
    expect(currentDraftOf(r, 'B')).toBeNull();
    const done = approveDraft(r, 'A');
    expect(done.participants.B!.clarification!.status).toBe('delivered');
    expect(done.participants.B!.clarification!.supplement!.approved).toBe(true);
    expect(currentDraftOf(done, 'A')).toBeNull();
  });
  test('can re-translate while reviewing', () => {
    const r = recordSupplementResult(clarifyingRoom('reviewing'), 'A', '새 보충', [], ok);
    expect(r.participants.B!.clarification!.supplement!.original).toBe('새 보충');
  });
  test('approve without reviewing supplement is invalid_state', () => {
    expect(code(() => approveDraft(clarifyingRoom(), 'A'))).toBe('invalid_state');
    expect(code(() => approveDraft(deliveredRoom(), 'A'))).toBe('invalid_state');
  });
  test('rejects when no pending clarification or delivered status', () => {
    expect(code(() => recordSupplementResult(deliveredRoom(), 'A', 'x', [], ok))).toBe('invalid_state');
    const done = approveDraft(recordSupplementResult(clarifyingRoom(), 'A', 'x', [], ok), 'A');
    expect(code(() => recordSupplementResult(done, 'A', 'x', [], ok))).toBe('invalid_state');
  });
  test('rejects outside delivered phase', () => {
    const closed = { ...clarifyingRoom(), phase: 'closed' as const };
    expect(code(() => recordSupplementResult(closed, 'A', 'x', [], ok))).toBe('invalid_state');
  });
  test('blocked supplement flags sender, keeps awaiting_sender', () => {
    const r = recordSupplementResult(clarifyingRoom(), 'A', 'x', [], blocked);
    expect(r.participants.A.blocked).toBe(true);
    expect(r.participants.A.blockedCount).toBe(1);
    expect(r.participants.B!.clarification!.status).toBe('awaiting_sender');
    expect(r.phase).toBe('delivered');
  });
  test('later ok supplement clears blocked', () => {
    const r = recordSupplementResult(clarifyingRoom(), 'A', 'x', [], blocked);
    const r2 = recordSupplementResult(r, 'A', 'y', [], ok);
    expect(r2.participants.A.blocked).toBe(false);
    expect(r2.participants.A.blockedCount).toBe(1);
  });
  test('blocked supplement counts toward sender total and can close room', () => {
    const room = clarifyingRoom();
    room.participants.A.blockedCount = 2;
    const r = recordSupplementResult(room, 'A', 'x', [], blocked);
    expect(r.participants.A.blockedCount).toBe(3);
    expect(r.phase).toBe('closed');
  });
});

describe('declineClarification', () => {
  test('decline only while awaiting_sender', () => {
    const r = declineClarification(clarifyingRoom(), 'A');
    expect(r.participants.B!.clarification!.status).toBe('declined');
    expect(code(() => declineClarification(clarifyingRoom('reviewing'), 'A'))).toBe('invalid_state');
    expect(code(() => declineClarification(r, 'A'))).toBe('invalid_state');
    expect(code(() => declineClarification(deliveredRoom(), 'A'))).toBe('invalid_state');
  });
  test('decline clears the sender blocked flag', () => {
    const room = clarifyingRoom();
    room.participants.A.blocked = true;
    const r = declineClarification(room, 'A');
    expect(r.participants.A.blocked).toBe(false);
  });
  test('requires delivered phase', () => {
    const closed = { ...clarifyingRoom(), phase: 'closed' as const };
    expect(code(() => declineClarification(closed, 'A'))).toBe('invalid_state');
  });
});

describe('consentReveal', () => {
  test('reveal blocked while clarification in progress', () => {
    expect(code(() => consentReveal(clarifyingRoom(), 'A'))).toBe('invalid_state');
    expect(code(() => consentReveal(clarifyingRoom('reviewing'), 'B'))).toBe('invalid_state');
  });
  test('allowed after declined clarification', () => {
    const r = consentReveal(declineClarification(clarifyingRoom(), 'A'), 'A');
    expect(r.participants.A.revealConsent).toBe(true);
  });
  test('both consents reveal', () => {
    const one = consentReveal(deliveredRoom(), 'A');
    expect(one.phase).toBe('delivered');
    expect(one.participants.A.revealConsent).toBe(true);
    expect(consentReveal(one, 'B').phase).toBe('revealed');
  });
  test('same side twice is invalid_state', () => {
    const one = consentReveal(deliveredRoom(), 'A');
    expect(code(() => consentReveal(one, 'A'))).toBe('invalid_state');
  });
  test('requires delivered phase', () => {
    expect(code(() => consentReveal(roomInPhase('writing'), 'A'))).toBe('invalid_state');
    const revealed = consentReveal(consentReveal(deliveredRoom(), 'A'), 'B');
    expect(code(() => consentReveal(revealed, 'A'))).toBe('invalid_state');
  });
});

describe('setSharedWant', () => {
  test('stores text', () => {
    expect(setSharedWant(deliveredRoom(), '서로 존중').sharedWant).toBe('서로 존중');
  });
});

describe('isExpired', () => {
  const room = deliveredRoom(); // createdAt 2026-12-12T00:00:00.000Z
  test('isExpired at exactly 24h is true, 23h59m is false', () => {
    expect(isExpired(room, new Date('2026-12-13T00:00:00.000Z'))).toBe(true);
    expect(isExpired(room, new Date('2026-12-12T23:59:00.000Z'))).toBe(false);
  });
});
