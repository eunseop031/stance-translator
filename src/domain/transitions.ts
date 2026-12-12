import { DomainError } from './errors';
import type {
  Draft,
  Hierarchy,
  Participant,
  Profile,
  Relationship,
  Room,
  Side,
  TranslateResult,
} from './types';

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

/** 한 참가자만 바꾼 새 방을 돌려준다. */
export function withParticipant(room: Room, side: Side, p: Participant): Room {
  return side === 'A'
    ? { ...room, participants: { ...room.participants, A: p } }
    : { ...room, participants: { ...room.participants, B: p } };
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
  const next = withParticipant(room, side, { ...me, profile: { ...profile } });
  const both = next.participants.A.profile && next.participants.B?.profile;
  return { ...next, phase: both ? 'writing' : 'profiling' };
}

const MAX_BLOCKS = 3;

export function recordStanceResult(
  room: Room,
  side: Side,
  original: string,
  keepPhrases: string[],
  result: TranslateResult,
): Room {
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (me.stance?.approved) throw new DomainError('invalid_state', '이미 승인했어요');
  if (result.safety === 'ok') {
    const stance: Draft = {
      original,
      translation: result.translation,
      keepPhrases: [...keepPhrases],
      approved: false,
    };
    return withParticipant(room, side, { ...me, stance, blocked: false });
  }
  const blockedCount = me.blockedCount + 1;
  const next = withParticipant(room, side, { ...me, stance: null, blocked: true, blockedCount });
  return blockedCount >= MAX_BLOCKS ? { ...next, phase: 'closed' } : next;
}

export function approveDraft(room: Room, side: Side): Room {
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (!me.stance) throw new DomainError('invalid_state', '승인할 입장이 없어요');
  if (me.stance.approved) throw new DomainError('invalid_state', '이미 승인했어요');
  const next = withParticipant(room, side, { ...me, stance: { ...me.stance, approved: true } });
  const both = next.participants.A.stance?.approved && next.participants.B?.stance?.approved;
  return both ? { ...next, phase: 'delivered' } : next;
}

/** 지금 내가 검토 중인 초안. 보충 설명 분기는 Task 3에서 추가한다. */
export function currentDraftOf(room: Room, side: Side): Draft | null {
  if (room.phase !== 'writing') return null;
  return requireParticipant(room, side).stance;
}
