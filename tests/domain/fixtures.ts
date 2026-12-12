import type { Phase, Room } from '@/domain/types';

const emptyParticipant = (token: string) => ({
  token,
  profile: null,
  stance: null,
  blockedCount: 0,
  blocked: false,
  clarification: null,
  revealConsent: false,
});

const profile = { hurtBy: 'x', hearWell: 'y' };

/** 테스트용 방. 이후 Task에서 delivered 등으로 확장한다. */
export function roomInPhase(phase: Extract<Phase, 'created' | 'profiling' | 'writing'>): Room {
  const room: Room = {
    id: 'r1',
    createdAt: '2026-12-12T00:00:00.000Z',
    relationship: { kind: 'friend', customLabel: null },
    hierarchy: null,
    phase,
    participants: { A: emptyParticipant('ta'), B: null },
    sharedWant: null,
  };
  if (phase === 'created') return room;
  room.participants.B = emptyParticipant('tb');
  if (phase === 'writing') {
    room.participants.A.profile = { ...profile };
    room.participants.B.profile = { ...profile };
  }
  return room;
}
