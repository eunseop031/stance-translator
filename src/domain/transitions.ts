import { DomainError } from './errors';
import type {
  Clarification,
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
  pendingOriginal: null,
  pendingFailed: false,
  pendingSince: null,
  questionBlocked: false,
});

/** 참가자가 있고 프로필을 냈거나 건너뛰었는가. */
export function profileDecided(p: Participant | null): boolean {
  return p !== null && p.profile !== null;
}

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
    phase: 'writing',
    participants: { ...room.participants, B: newParticipant(tokenB) },
  };
}

function requireUndecidedProfile(room: Room, side: Side): Participant {
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (me.profile !== null) throw new DomainError('invalid_state', '이미 프로필을 정했어요');
  return me;
}

export function submitProfile(room: Room, side: Side, profile: Profile): Room {
  const me = requireUndecidedProfile(room, side);
  if (!profile.hurtBy.trim() || !profile.hearWell.trim()) {
    throw new DomainError('invalid_input', '프로필을 채워 주세요');
  }
  return withParticipant(room, side, { ...me, profile: { ...profile } });
}

export function skipProfile(room: Room, side: Side): Room {
  const me = requireUndecidedProfile(room, side);
  return withParticipant(room, side, { ...me, profile: 'skipped' });
}

const MAX_BLOCKS = 3;

/** 거부 처리 공통: 보낸 사람에게 거부 표시와 누적 횟수를 반영하고, 한도에 닿으면 방을 닫는다. */
function applyBlocked(room: Room, side: Side, me: Participant, flag: 'blocked' | 'questionBlocked'): Room {
  const blockedCount = me.blockedCount + 1;
  const next = withParticipant(room, side, { ...me, [flag]: true, blockedCount });
  return blockedCount >= MAX_BLOCKS ? { ...next, phase: 'closed' } : next;
}

/** 상대 프로필이 아직이라 번역을 미룰 원문을 저장한다. 상대 프로필은 검사하지 않는다(경쟁은 서비스가 처리). */
export function savePendingStance(room: Room, side: Side, original: string, at: Date): Room {
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (!profileDecided(me)) throw new DomainError('invalid_state', '먼저 프로필을 정해 주세요');
  if (me.stance !== null) throw new DomainError('invalid_state', '이미 입장이 있어요');
  return withParticipant(room, side, {
    ...me,
    pendingOriginal: original,
    pendingFailed: false,
    pendingSince: at.toISOString(),
    blocked: false,
  });
}

/** 이 시간이 지나도 끝나지 않은 번역은 멈춘 것으로 보고 다시 보낼 수 있게 한다. */
export const PENDING_STALE_MS = 60_000;

/** 내 글을 번역하는 중인가: 상대가 정했고, 실패 표시가 없으며, 아직 오래되지 않았다. */
export function pendingInFlight(room: Room, side: Side, now: Date): boolean {
  const me = room.participants[side];
  if (!me || me.pendingOriginal === null || me.pendingFailed) return false;
  if (!profileDecided(room.participants[otherSide(side)])) return false;
  return me.pendingSince === null || now.getTime() - new Date(me.pendingSince).getTime() < PENDING_STALE_MS;
}

function requirePending(room: Room, side: Side, original: string): Participant {
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (me.pendingOriginal === null || me.pendingOriginal !== original) {
    throw new DomainError('invalid_state', '기다리는 원문이 아니에요');
  }
  return me;
}

export function markPendingFailed(room: Room, side: Side, original: string): Room {
  const me = requirePending(room, side, original);
  return withParticipant(room, side, { ...me, pendingFailed: true });
}

export function recordPendingResult(
  room: Room,
  side: Side,
  original: string,
  result: TranslateResult,
): Room {
  requirePending(room, side, original);
  return recordStanceResult(room, side, original, result);
}

export function recordStanceResult(
  room: Room,
  side: Side,
  original: string,
  result: TranslateResult,
): Room {
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (!profileDecided(me)) throw new DomainError('invalid_state', '먼저 프로필을 정해 주세요');
  if (me.stance?.approved) throw new DomainError('invalid_state', '이미 승인했어요');
  if (result.safety === 'ok') {
    const stance: Draft = {
      original,
      translation: result.translation,
      approved: false,
    };
    return withParticipant(room, side, {
      ...me,
      stance,
      blocked: false,
      pendingOriginal: null,
      pendingFailed: false,
      pendingSince: null,
    });
  }
  return applyBlocked(room, side, { ...me, stance: null, pendingOriginal: null, pendingFailed: false, pendingSince: null }, 'blocked');
}

export function approveDraft(room: Room, side: Side): Room {
  if (room.phase === 'delivered') {
    const receiverSide = otherSide(side);
    const receiver = requireParticipant(room, receiverSide);
    const c = receiver.clarification;
    if (!c || c.status !== 'reviewing' || !c.supplement) {
      throw new DomainError('invalid_state', '승인할 보충 설명이 없어요');
    }
    const clarification: Clarification = {
      ...c,
      status: 'delivered',
      supplement: { ...c.supplement, approved: true },
    };
    return withParticipant(room, receiverSide, { ...receiver, clarification });
  }
  if (room.phase !== 'writing') throw new DomainError('invalid_state');
  const me = requireParticipant(room, side);
  if (!me.stance) throw new DomainError('invalid_state', '승인할 입장이 없어요');
  if (me.stance.approved) throw new DomainError('invalid_state', '이미 승인했어요');
  const next = withParticipant(room, side, { ...me, stance: { ...me.stance, approved: true } });
  const both = next.participants.A.stance?.approved && next.participants.B?.stance?.approved;
  return both ? { ...next, phase: 'delivered' } : next;
}

/** 지금 내가 검토 중인 초안. */
export function currentDraftOf(room: Room, side: Side): Draft | null {
  if (room.phase === 'writing') return requireParticipant(room, side).stance;
  if (room.phase === 'delivered') {
    const c = room.participants[otherSide(side)]?.clarification;
    return c?.status === 'reviewing' ? c.supplement : null;
  }
  return null;
}

function requireDelivered(room: Room): void {
  if (room.phase !== 'delivered') throw new DomainError('invalid_state');
}

/** side = 질문하는 사람(번역을 받은 사람). 질문 번역 결과를 초안으로 저장한다. */
export function recordQuestionResult(
  room: Room,
  side: Side,
  phrase: string,
  question: string,
  result: TranslateResult,
): Room {
  requireDelivered(room);
  const me = requireParticipant(room, side);
  if (me.clarification) throw new DomainError('invalid_state', '이미 물어봤어요');
  const partnerText = requireParticipant(room, otherSide(side)).stance?.translation.text ?? '';
  if (!phrase.trim() || !partnerText.includes(phrase)) {
    throw new DomainError('invalid_input', '상대의 번역문에 있는 구절을 골라 주세요');
  }
  if (!question.trim()) throw new DomainError('invalid_input', '질문을 적어 주세요');
  if (result.safety === 'blocked') return applyBlocked(room, side, me, 'questionBlocked');
  const clarification: Clarification = {
    phrase,
    question,
    translatedQuestion: result.translation.text,
    status: 'drafting',
    supplement: null,
  };
  return withParticipant(room, side, { ...me, clarification, questionBlocked: false });
}

function requireDrafting(room: Room, side: Side): { me: Participant; clarification: Clarification } {
  requireDelivered(room);
  const me = requireParticipant(room, side);
  const c = me.clarification;
  if (!c || c.status !== 'drafting') throw new DomainError('invalid_state', '보낼 질문 초안이 없어요');
  return { me, clarification: c };
}

/** 확인한 번역 질문을 상대에게 보낸다. */
export function sendClarification(room: Room, side: Side): Room {
  const { me, clarification } = requireDrafting(room, side);
  return withParticipant(room, side, { ...me, clarification: { ...clarification, status: 'awaiting_sender' } });
}

/** 보내기 전 초안을 버려 다시 쓸 수 있게 한다. */
export function discardClarification(room: Room, side: Side): Room {
  const { me } = requireDrafting(room, side);
  return withParticipant(room, side, { ...me, clarification: null });
}

export function recordSupplementResult(
  room: Room,
  senderSide: Side,
  original: string,
  result: TranslateResult,
): Room {
  requireDelivered(room);
  const sender = requireParticipant(room, senderSide);
  const receiverSide = otherSide(senderSide);
  const receiver = requireParticipant(room, receiverSide);
  const c = receiver.clarification;
  if (!c || (c.status !== 'awaiting_sender' && c.status !== 'reviewing')) {
    throw new DomainError('invalid_state', '보충할 요청이 없어요');
  }
  if (result.safety === 'ok') {
    const supplement: Draft = {
      original,
      translation: result.translation,
      approved: false,
    };
    const withSupplement = withParticipant(room, receiverSide, {
      ...receiver,
      clarification: { ...c, status: 'reviewing', supplement },
    });
    return withParticipant(withSupplement, senderSide, { ...sender, blocked: false });
  }
  return applyBlocked(room, senderSide, sender, 'blocked');
}

export function declineClarification(room: Room, senderSide: Side): Room {
  requireDelivered(room);
  const receiverSide = otherSide(senderSide);
  const receiver = requireParticipant(room, receiverSide);
  const c = receiver.clarification;
  if (!c || c.status !== 'awaiting_sender') {
    throw new DomainError('invalid_state', '거절할 요청이 없어요');
  }
  const declined = withParticipant(room, receiverSide, {
    ...receiver,
    clarification: { ...c, status: 'declined' },
  });
  return withParticipant(declined, senderSide, { ...requireParticipant(declined, senderSide), blocked: false });
}

export function setSharedWant(room: Room, text: string): Room {
  return { ...room, sharedWant: text };
}

export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

export function isExpired(room: Room, now: Date): boolean {
  return now.getTime() - new Date(room.createdAt).getTime() >= ROOM_TTL_MS;
}
