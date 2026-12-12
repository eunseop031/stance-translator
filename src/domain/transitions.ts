import { DomainError } from './errors';
import type { Hierarchy, Participant, Profile, Relationship, Room, Side } from './types';

const newParticipant = (token: string): Participant => ({
  token,
  profile: null,
  stance: null,
  blockedCount: 0,
  blocked: false,
  clarification: null,
  revealConsent: false,
});

export function otherSide(side: Side): Side {
  return side === 'A' ? 'B' : 'A';
}

export function requireParticipant(room: Room, side: Side): Participant {
  const p = room.participants[side];
  if (!p) throw new DomainError('invalid_state', `참가자 ${side}가 아직 없어요`);
  return p;
}

export function createRoom(input: {
  id: string;
  now: Date;
  tokenA: string;
  relationship: Relationship;
  hierarchy: Hierarchy | null;
}): Room {
  const { relationship } = input;
  if (relationship.kind === 'custom' && !relationship.customLabel?.trim()) {
    throw new DomainError('invalid_input', '관계 이름이 필요해요');
  }
  const needsHierarchy = relationship.kind === 'family' || relationship.kind === 'coworker';
  if (needsHierarchy && !input.hierarchy) {
    throw new DomainError('invalid_input', '위아래 관계가 필요해요');
  }
  return {
    id: input.id,
    createdAt: input.now.toISOString(),
    relationship: { ...relationship },
    hierarchy: needsHierarchy ? input.hierarchy : null,
    phase: 'created',
    participants: { A: newParticipant(input.tokenA), B: null },
    sharedWant: null,
  };
}

export function joinRoom(room: Room, tokenB: string): Room {
  if (room.participants.B) throw new DomainError('room_full');
  if (room.phase !== 'created') throw new DomainError('invalid_state');
  return {
    ...room,
    phase: 'profiling',
    participants: { ...room.participants, B: newParticipant(tokenB) },
  };
}

export function submitProfile(room: Room, side: Side, profile: Profile): Room {
  if (room.phase !== 'profiling') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (me.profile) throw new DomainError('invalid_state', '이미 프로필을 냈어요');
  if (!profile.hurtBy.trim() || !profile.hearWell.trim()) {
    throw new DomainError('invalid_input', '프로필을 채워 주세요');
  }
  const participants = {
    ...room.participants,
    [side]: { ...me, profile: { ...profile } },
  } as Room['participants'];
  const both = participants.A.profile && participants.B?.profile;
  return { ...room, participants, phase: both ? 'writing' : 'profiling' };
}
