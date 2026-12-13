import type { ClarificationStatus, Draft, Hierarchy, Participant, Relationship, Room, Side } from '@/domain/types';
import { otherSide } from '@/domain/transitions';

export type Stage =
  | 'waiting_join' | 'profile' | 'write' | 'waiting_translation' | 'blocked'
  | 'review' | 'waiting_review' | 'delivered' | 'closed';
export type PartnerStage = 'not_joined' | 'profile' | 'writing' | 'done';

export interface RoomView {
  roomId: string; me: Side; stage: Stage; partnerStage: PartnerStage;
  relationship: Relationship; hierarchy: Hierarchy | null;
  rewritesLeft: number;
  myDraft: Draft | null;
  pending: { original: string; failed: boolean } | null; // 내 글이라 원문을 보여도 된다
  received: { text: string } | null;
  sharedWant: string | null;
  myRequest: { phrase: string; question: string; status: ClarificationStatus; supplementText: string | null } | null;
  questionBlocked: boolean;
  incoming: { phrase: string; question: string; status: ClarificationStatus; myBlocked: boolean; draft: Draft | null } | null;
}

/** 내 것이므로 원문을 포함해도 되는 초안을 복사한다(배열도 복사). */
function copyDraft(d: Draft): Draft {
  return {
    original: d.original,
    translation: {
      text: d.translation.text,
      changes: d.translation.changes.map((c) => ({
        original: c.original,
        replacement: c.replacement,
        reason: c.reason,
        profileBasis: c.profileBasis,
      })),
    },
    approved: d.approved,
  };
}

function stageOf(room: Room, me: Participant): Stage {
  switch (room.phase) {
    case 'created': return 'waiting_join';
    case 'writing':
      if (me.profile === null) return 'profile';
      if (me.blocked) return 'blocked';
      if (me.stance === null) return me.pendingOriginal !== null ? 'waiting_translation' : 'write';
      return me.stance.approved ? 'waiting_review' : 'review';
    case 'delivered': return 'delivered';
    case 'closed': return 'closed';
  }
}

function partnerStageOf(room: Room, partner: Participant | null): PartnerStage {
  if (partner === null) return 'not_joined';
  switch (room.phase) {
    case 'created': return 'not_joined';
    case 'writing':
      if (partner.profile === null) return 'profile';
      return partner.stance?.approved ? 'done' : 'writing';
    default: return 'done';
  }
}

export function viewFor(room: Room, me: Side): RoomView {
  const mine = room.participants[me];
  const partner = room.participants[otherSide(me)];
  if (mine === null) throw new Error('participant missing');

  const base = {
    roomId: room.id,
    me,
    relationship: { kind: room.relationship.kind, customLabel: room.relationship.customLabel },
    hierarchy: room.hierarchy,
  };

  if (room.phase === 'closed') {
    return {
      ...base,
      stage: 'closed',
      partnerStage: 'done',
      rewritesLeft: 0,
      myDraft: null,
      pending: null,
      received: null,
      sharedWant: null,
      myRequest: null,
      questionBlocked: false,
      incoming: null,
    };
  }

  const shown = room.phase === 'delivered';
  const showDraft = room.phase === 'writing' || shown;

  const myClar = shown ? mine.clarification : null;
  const partnerClar = shown && partner && partner.clarification?.status !== 'drafting' ? partner.clarification : null;
  const partnerSupp = myClar?.status === 'delivered' ? myClar.supplement : null;

  return {
    ...base,
    stage: stageOf(room, mine),
    partnerStage: partnerStageOf(room, partner),
    rewritesLeft: Math.max(0, 3 - mine.blockedCount),
    myDraft: showDraft && mine.stance ? copyDraft(mine.stance) : null,
    pending:
      room.phase === 'writing' && mine.pendingOriginal !== null
        ? { original: mine.pendingOriginal, failed: mine.pendingFailed }
        : null,
    received: shown && partner?.stance ? { text: partner.stance.translation.text } : null,
    sharedWant: shown ? room.sharedWant : null,
    myRequest: myClar
      ? {
          phrase: myClar.phrase,
          question: myClar.translatedQuestion,
          status: myClar.status,
          supplementText: partnerSupp ? partnerSupp.translation.text : null,
        }
      : null,
    questionBlocked: shown ? mine.questionBlocked : false,
    incoming: partnerClar
      ? {
          phrase: partnerClar.phrase,
          question: partnerClar.translatedQuestion,
          status: partnerClar.status,
          myBlocked: mine.blocked,
          draft: partnerClar.supplement ? copyDraft(partnerClar.supplement) : null,
        }
      : null,
  };
}
