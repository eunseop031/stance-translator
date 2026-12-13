import { expect, test } from 'vitest';
import { upgradeRoom } from '@/domain/legacy';
import { viewFor } from '@/domain/view';
import { clarifyingRoom, deliveredRoom, roomInPhase } from './fixtures';

test('revealed room reads as delivered without consent fields', () => {
  const raw: Record<string, unknown> = { ...deliveredRoom(), phase: 'revealed' };
  const participants = raw.participants as Record<'A' | 'B', Record<string, unknown>>;
  participants.A.revealConsent = true;
  participants.B.revealConsent = true;
  const room = upgradeRoom(structuredClone(raw));
  expect(room.phase).toBe('delivered');
  expect(room.participants.A).not.toHaveProperty('revealConsent');
  expect(room.participants.B).not.toHaveProperty('revealConsent');
  expect(viewFor(room, 'A').stage).toBe('delivered');
});

test('current rooms pass through unchanged', () => {
  const room = clarifyingRoom('reviewing');
  expect(upgradeRoom(structuredClone(room))).toEqual(room);
});

test('profiling room reads as writing with pending defaults', () => {
  const raw: any = structuredClone(roomInPhase('writing', { profiles: false })); // eslint-disable-line @typescript-eslint/no-explicit-any
  raw.phase = 'profiling';
  delete raw.participants.A.pendingOriginal;
  delete raw.participants.A.pendingFailed;
  const room = upgradeRoom(raw);
  expect(room.phase).toBe('writing');
  expect(room.participants.A).toMatchObject({ pendingOriginal: null, pendingFailed: false });
});
