import { expect, test } from 'vitest';
import { upgradeRoom } from '@/domain/legacy';
import { viewFor } from '@/domain/view';
import { clarifyingRoom, deliveredRoom } from './fixtures';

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
