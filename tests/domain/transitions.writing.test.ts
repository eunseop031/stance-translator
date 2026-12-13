import { describe, expect, test } from 'vitest';
import {
  approveDraft,
  currentDraftOf,
  markPendingFailed,
  recordPendingResult,
  recordStanceResult,
  PENDING_STALE_MS,
  pendingInFlight,
  savePendingStance,
  skipProfile,
} from '@/domain/transitions';
import { viewFor } from '@/domain/view';
import type { TranslateResult } from '@/domain/types';
import { roomInPhase, writingRoomWithStances } from './fixtures';

const OK: TranslateResult = { safety: 'ok', translation: { text: '번역', changes: [] } };
const BLOCK: TranslateResult = { safety: 'blocked', category: 'threat' };
const invalidState = expect.objectContaining({ code: 'invalid_state' });

describe('recordStanceResult', () => {
  test('ok result creates unapproved stance and clears blocked', () => {
    const blocked = recordStanceResult(roomInPhase('writing'), 'A', '위험한 글', BLOCK);
    expect(blocked.participants.A.blocked).toBe(true);
    const r = recordStanceResult(blocked, 'A', '원문', OK);
    expect(r.participants.A.blocked).toBe(false);
    expect(r.participants.A.blockedCount).toBe(1);
    expect(r.participants.A.stance).toEqual({
      original: '원문',
      translation: OK.safety === 'ok' ? OK.translation : null,
      approved: false,
    });
  });

  test('retranslation overwrites the stance', () => {
    const first = recordStanceResult(roomInPhase('writing'), 'A', '첫 글', OK);
    const second = recordStanceResult(first, 'A', '둘째 글', OK);
    expect(second.participants.A.stance?.original).toBe('둘째 글');
  });

  test('blocked result stores nothing of the text', () => {
    const r = recordStanceResult(roomInPhase('writing'), 'A', '위험한 글', BLOCK);
    expect(r.participants.A.stance).toBeNull();
    expect(JSON.stringify(r)).not.toContain('위험한 글');
    expect(r.participants.A).toMatchObject({ blocked: true, blockedCount: 1 });
  });

  test('blocked result clears an earlier unapproved stance', () => {
    const first = recordStanceResult(roomInPhase('writing'), 'A', '첫 글', OK);
    const r = recordStanceResult(first, 'A', '위험한 글', BLOCK);
    expect(r.participants.A.stance).toBeNull();
  });

  test('third block closes the room', () => {
    let r = roomInPhase('writing');
    r = recordStanceResult(r, 'A', 'x', BLOCK);
    r = recordStanceResult(r, 'A', 'x', BLOCK);
    expect(r.phase).toBe('writing');
    r = recordStanceResult(r, 'A', 'x', BLOCK);
    expect(r.phase).toBe('closed');
    expect(r.participants.A.blockedCount).toBe(3);
  });

  test('any result in a closed room is invalid_state', () => {
    let r = roomInPhase('writing');
    for (let i = 0; i < 3; i++) r = recordStanceResult(r, 'A', 'x', BLOCK);
    expect(() => recordStanceResult(r, 'B', 'x', OK)).toThrow(invalidState);
  });

  test('stance result after approval is invalid_state', () => {
    const approved = approveDraft(writingRoomWithStances(), 'A');
    expect(() => recordStanceResult(approved, 'A', 'x', OK)).toThrow(invalidState);
    expect(() => recordStanceResult(approved, 'A', 'x', BLOCK)).toThrow(invalidState);
  });

  test('outside writing phase is invalid_state', () => {
    expect(() => recordStanceResult(roomInPhase('created'), 'A', 'x', OK)).toThrow(invalidState);
  });

  test('does not mutate the input room', () => {
    const room = roomInPhase('writing');
    const snapshot = JSON.stringify(room);
    recordStanceResult(room, 'A', 'x', OK);
    expect(JSON.stringify(room)).toBe(snapshot);
  });
});

describe('approveDraft', () => {
  test('one approval keeps writing', () => {
    const r = approveDraft(writingRoomWithStances(), 'A');
    expect(r.phase).toBe('writing');
    expect(r.participants.A.stance?.approved).toBe(true);
    expect(r.participants.B?.stance?.approved).toBe(false);
  });

  test('both approvals move to delivered', () => {
    const r = approveDraft(approveDraft(writingRoomWithStances(), 'A'), 'B');
    expect(r.phase).toBe('delivered');
  });

  test('approve twice is rejected without changing room', () => {
    const once = approveDraft(writingRoomWithStances(), 'A');
    const snapshot = JSON.stringify(once);
    expect(() => approveDraft(once, 'A')).toThrow(invalidState);
    expect(JSON.stringify(once)).toBe(snapshot);
  });

  test('approve without a stance is invalid_state', () => {
    expect(() => approveDraft(roomInPhase('writing'), 'A')).toThrow(invalidState);
  });

  test('outside writing phase is invalid_state', () => {
    expect(() => approveDraft(roomInPhase('created'), 'A')).toThrow(invalidState);
  });
});

describe('currentDraftOf', () => {
  test('returns the stance while writing, null when none', () => {
    expect(currentDraftOf(roomInPhase('writing'), 'A')).toBeNull();
    const room = writingRoomWithStances();
    expect(currentDraftOf(room, 'A')).toBe(room.participants.A.stance);
  });

  test('null outside writing', () => {
    expect(currentDraftOf(roomInPhase('created'), 'A')).toBeNull();
  });
});

const T0 = new Date('2026-12-12T00:00:00.000Z');
describe('pending stance', () => {
  const undecided = () => roomInPhase('writing', { profiles: false });
  test('pending stance is saved, failed, then translated', () => {
    const r = skipProfile(undecided(), 'A');
    const p = savePendingStance(r, 'A', '원문', T0);
    expect(p.participants.A).toMatchObject({ pendingOriginal: '원문', pendingFailed: false, stance: null });
    const f = markPendingFailed(p, 'A', '원문');
    expect(f.participants.A.pendingFailed).toBe(true);
    const done = recordPendingResult(f, 'A', '원문', OK);
    expect(done.participants.A).toMatchObject({ pendingOriginal: null, pendingFailed: false, stance: { original: '원문' } });
    expect(() => recordPendingResult(done, 'A', '원문', OK)).toThrow(invalidState);
  });
  test('pending result needs the same original', () => {
    const p = savePendingStance(skipProfile(undecided(), 'A'), 'A', '원문', T0);
    expect(() => recordPendingResult(p, 'A', '다른 글', OK)).toThrow(invalidState);
    expect(() => markPendingFailed(p, 'A', '다른 글')).toThrow(invalidState);
  });
  test('blocked pending result counts and clears pending', () => {
    const p = savePendingStance(skipProfile(undecided(), 'A'), 'A', '원문', T0);
    const b = recordPendingResult(p, 'A', '원문', BLOCK);
    expect(b.participants.A).toMatchObject({ pendingOriginal: null, blocked: true, blockedCount: 1 });
  });
  test('saving a pending stance after a block clears blocked and reaches waiting_translation', () => {
    let r = skipProfile(undecided(), 'A');
    r = recordStanceResult(r, 'A', '위험한 글', BLOCK);
    expect(r.participants.A.blocked).toBe(true);
    r = savePendingStance(r, 'A', '고친 글', T0);
    expect(r.participants.A).toMatchObject({ blocked: false, pendingOriginal: '고친 글', blockedCount: 1 });
    expect(viewFor(r, 'A').stage).toBe('waiting_translation');
  });
  test('plain recordStanceResult after a failed pending clears pending', () => {
    let r = skipProfile(skipProfile(undecided(), 'A'), 'B');
    r = markPendingFailed(savePendingStance(r, 'A', '원문', T0), 'A', '원문');
    expect(r.participants.A).toMatchObject({ pendingOriginal: '원문', pendingFailed: true });
    const done = recordStanceResult(r, 'A', '원문', OK);
    expect(done.participants.A).toMatchObject({ pendingOriginal: null, pendingFailed: false, stance: { original: '원문' } });
  });
  test('pendingSince is set on save, kept on failure, cleared on result', () => {
    const p = savePendingStance(skipProfile(skipProfile(undecided(), 'A'), 'B'), 'A', '원문', T0);
    expect(p.participants.A.pendingSince).toBe(T0.toISOString());
    expect(markPendingFailed(p, 'A', '원문').participants.A.pendingSince).toBe(T0.toISOString());
    expect(recordPendingResult(p, 'A', '원문', OK).participants.A.pendingSince).toBeNull();
    expect(recordStanceResult(p, 'A', '원문', OK).participants.A.pendingSince).toBeNull();
    expect(recordStanceResult(p, 'A', '원문', BLOCK).participants.A.pendingSince).toBeNull();
  });
  test('pendingInFlight: decided partner, not failed, fresh', () => {
    const base = skipProfile(undecided(), 'A');
    const waiting = savePendingStance(base, 'A', '원문', T0);
    const at = (ms: number) => new Date(T0.getTime() + ms);
    expect(pendingInFlight(waiting, 'A', at(1000))).toBe(false); // 상대가 아직 정하지 않음
    const decided = skipProfile(waiting, 'B');
    expect(pendingInFlight(decided, 'A', at(PENDING_STALE_MS - 1))).toBe(true);
    expect(pendingInFlight(decided, 'A', at(PENDING_STALE_MS))).toBe(false);
    expect(pendingInFlight(markPendingFailed(decided, 'A', '원문'), 'A', at(1000))).toBe(false);
    expect(pendingInFlight(decided, 'B', at(1000))).toBe(false);
    const legacy = structuredClone(decided);
    legacy.participants.A.pendingSince = null;
    expect(pendingInFlight(legacy, 'A', at(10 * PENDING_STALE_MS))).toBe(true);
  });
  test('writing requires my own profile decision first', () => {
    const r = undecided();
    expect(() => savePendingStance(r, 'A', '원문', T0)).toThrow(invalidState);
    expect(() => recordStanceResult(r, 'A', '원문', OK)).toThrow(invalidState);
  });
});
