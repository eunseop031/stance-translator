import type { ClarificationStatus, Draft, Hierarchy, Participant, Relationship, Room, Side } from '@/domain/types';
import { otherSide } from '@/domain/transitions';

export type Stage =
  | 'waiting_join' | 'profile' | 'waiting_profile' | 'write' | 'blocked'
  | 'review' | 'waiting_review' | 'delivered' | 'revealed' | 'closed';
export type PartnerStage = 'not_joined' | 'profile' | 'writing' | 'done';

export interface RoomView {
  roomId: string; me: Side; stage: Stage; partnerStage: PartnerStage;
  relationship: Relationship; hierarchy: Hierarchy | null;
  rewritesLeft: number;
  myDraft: Draft | null;
  received: { text: string } | null;
  sharedWant: string | null;
  myRequest: { phrase: string; question: string; status: ClarificationStatus; supplementText: string | null } | null;
  incoming: { phrase: string; question: string; status: ClarificationStatus; myBlocked: boolean; draft: Draft | null } | null;
  reveal: { myConsent: boolean; partnerConsent: boolean; canConsent: boolean };
  revealed: { partnerOriginal: string; partnerSupplementOriginal: string | null } | null;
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
    keepPhrases: [...d.keepPhrases],
    approved: d.approved,
  };
}

function stageOf(room: Room, me: Participant): Stage {
  switch (room.phase) {
    case 'created': return 'waiting_join';
    case 'profiling': return me.profile === null ? 'profile' : 'waiting_profile';
    case 'writing':
      if (me.blocked) return 'blocked';
      if (me.stance === null) return 'write';
      return me.stance.approved ? 'waiting_review' : 'review';
    case 'delivered': return 'delivered';
    case 'revealed': return 'revealed';
    case 'closed': return 'closed';
  }
}

function partnerStageOf(room: Room, partner: Participant | null): PartnerStage {
  if (partner === null) return 'not_joined';
  switch (room.phase) {
    case 'created': return 'not_joined';
    case 'profiling': return partner.profile === null ? 'profile' : 'done';
    case 'writing': return partner.stance?.approved ? 'done' : 'writing';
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
      received: null,
      sharedWant: null,
      myRequest: null,
      incoming: null,
      reveal: { myConsent: false, partnerConsent: false, canConsent: false },
      revealed: null,
    };
  }

  const shown = room.phase === 'delivered' || room.phase === 'revealed';
  const showDraft = room.phase === 'writing' || shown;

  const myClar = shown ? mine.clarification : null;
  const partnerClar = shown && partner ? partner.clarification : null;
  const pending = (s: ClarificationStatus) => s === 'awaiting_sender' || s === 'reviewing';
  const canConsent =
    room.phase === 'delivered' &&
    !mine.revealConsent &&
    !(myClar && pending(myClar.status)) &&
    !(partnerClar && pending(partnerClar.status));

  const partnerSupp = myClar?.status === 'delivered' ? myClar.supplement : null;

  return {
    ...base,
    stage: stageOf(room, mine),
    partnerStage: partnerStageOf(room, partner),
    rewritesLeft: Math.max(0, 3 - mine.blockedCount),
    myDraft: showDraft && mine.stance ? copyDraft(mine.stance) : null,
    received: shown && partner?.stance ? { text: partner.stance.translation.text } : null,
    sharedWant: shown ? room.sharedWant : null,
    myRequest: myClar
      ? {
          phrase: myClar.phrase,
          question: myClar.question,
          status: myClar.status,
          supplementText: partnerSupp ? partnerSupp.translation.text : null,
        }
      : null,
    incoming: partnerClar
      ? {
          phrase: partnerClar.phrase,
          question: partnerClar.question,
          status: partnerClar.status,
          myBlocked: mine.blocked,
          draft: partnerClar.supplement ? copyDraft(partnerClar.supplement) : null,
        }
      : null,
    reveal: {
      myConsent: shown ? mine.revealConsent : false,
      partnerConsent: shown && partner ? partner.revealConsent : false,
      canConsent,
    },
    revealed:
      room.phase === 'revealed' && partner?.stance
        ? {
            partnerOriginal: partner.stance.original,
            partnerSupplementOriginal: partnerSupp ? partnerSupp.original : null,
          }
        : null,
  };
}
