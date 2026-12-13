import { describe, expect, test } from 'vitest';
import { createRoom, joinRoom, skipProfile, submitProfile } from '@/domain/transitions';
import { DomainError } from '@/domain/errors';
import { roomInPhase } from './fixtures';

const base = { id: 'r1', now: new Date('2026-12-12T00:00:00Z'), tokenA: 'ta' };
const friendRoom = () => createRoom({ ...base, relationship: { kind: 'friend', customLabel: null }, hierarchy: null });

describe('setup transitions', () => {
  test('createRoom requires hierarchy only for family/coworker', () => {
    expect(() => createRoom({ ...base, relationship: { kind: 'family', customLabel: null }, hierarchy: null })).toThrow(DomainError);
    expect(createRoom({ ...base, relationship: { kind: 'friend', customLabel: null }, hierarchy: 'A_senior' }).hierarchy).toBeNull();
    const r = createRoom({ ...base, relationship: { kind: 'coworker', customLabel: null }, hierarchy: 'B_senior' });
    expect(r).toMatchObject({ phase: 'created', hierarchy: 'B_senior', createdAt: '2026-12-12T00:00:00.000Z', sharedWant: null });
    expect(r.participants.B).toBeNull();
  });
  test('custom relationship needs a non-empty label', () => {
    expect(() => createRoom({ ...base, relationship: { kind: 'custom', customLabel: '  ' }, hierarchy: null })).toThrow(DomainError);
  });
  test('join goes straight to writing; second join is room_full', () => {
    const r = joinRoom(friendRoom(), 'tb');
    expect(r.phase).toBe('writing');
    expect(() => joinRoom(r, 'tc')).toThrow(expect.objectContaining({ code: 'room_full' }));
  });
  test('profile can be submitted or skipped once, without waiting for the partner', () => {
    const r = roomInPhase('writing', { profiles: false });
    const skipped = skipProfile(r, 'A');
    expect(skipped.participants.A.profile).toBe('skipped');
    expect(skipped.phase).toBe('writing');
    expect(() => skipProfile(skipped, 'A')).toThrow(expect.objectContaining({ code: 'invalid_state' }));
    expect(() => submitProfile(skipped, 'A', { hurtBy: 'x', hearWell: 'y' })).toThrow(expect.objectContaining({ code: 'invalid_state' }));
    expect(submitProfile(r, 'B', { hurtBy: 'x', hearWell: 'y' }).participants.B!.profile).toEqual({ hurtBy: 'x', hearWell: 'y' });
  });
  test('submitProfile twice is invalid_state', () => {
    const r = submitProfile(joinRoom(friendRoom(), 'tb'), 'A', { hurtBy: 'x', hearWell: 'y' });
    expect(() => submitProfile(r, 'A', { hurtBy: 'x', hearWell: 'y' })).toThrow(expect.objectContaining({ code: 'invalid_state' }));
  });
  test('transitions do not mutate input', () => {
    const r = friendRoom();
    const snapshot = JSON.stringify(r);
    joinRoom(r, 'tb');
    expect(JSON.stringify(r)).toBe(snapshot);
  });
  test('submitProfile before join is invalid_state; empty profile is invalid_input', () => {
    expect(() => submitProfile(friendRoom(), 'A', { hurtBy: 'x', hearWell: 'y' })).toThrow(expect.objectContaining({ code: 'invalid_state' }));
    expect(() => submitProfile(roomInPhase('writing', { profiles: false }), 'A', { hurtBy: ' ', hearWell: 'y' })).toThrow(expect.objectContaining({ code: 'invalid_input' }));
  });
});
