import { describe, expect, test } from 'vitest';
import { createRoom, joinRoom, submitProfile } from '@/domain/transitions';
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
  test('joinRoom moves to profiling; second join is room_full', () => {
    const r = joinRoom(friendRoom(), 'tb');
    expect(r.phase).toBe('profiling');
    expect(() => joinRoom(r, 'tc')).toThrow(expect.objectContaining({ code: 'room_full' }));
  });
  test('both profiles move room to writing', () => {
    let r = joinRoom(friendRoom(), 'tb');
    r = submitProfile(r, 'A', { hurtBy: 'x', hearWell: 'y' });
    expect(r.phase).toBe('profiling');
    r = submitProfile(r, 'B', { hurtBy: 'x', hearWell: 'y' });
    expect(r.phase).toBe('writing');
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
    expect(() => submitProfile(roomInPhase('profiling'), 'A', { hurtBy: ' ', hearWell: 'y' })).toThrow(expect.objectContaining({ code: 'invalid_input' }));
  });
});
