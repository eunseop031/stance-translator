import type { Phase, Room } from '@/domain/types';

const emptyParticipant = (token: string) => ({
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

const profile = { hurtBy: 'x', hearWell: 'y' };

/** 테스트용 방. 이후 Task에서 delivered 등으로 확장한다. */
export function roomInPhase(
  phase: Extract<Phase, 'created' | 'writing'>,
  opts: { profiles?: boolean } = {},
): Room {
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
  if (phase === 'writing' && opts.profiles !== false) {
    room.participants.A.profile = { ...profile };
    room.participants.B.profile = { ...profile };
  }
  return room;
}

/** 두 사람 모두 번역된 입장이 있는(미승인) writing 방. */
export function writingRoomWithStances(): Room {
  const room = roomInPhase('writing');
  const draft = (original: string) => ({
    original,
    translation: { text: `번역:${original}`, changes: [] },
    approved: false,
  });
  room.participants.A.stance = draft('A의 글');
  room.participants.B!.stance = draft('B의 글');
  return room;
}

const approvedDraft = (original: string) => ({
  original,
  translation: { text: `번역:${original}`, changes: [] },
  approved: true,
});

/** 두 입장이 모두 승인되어 전달된 방. */
export function deliveredRoom(): Room {
  const room = writingRoomWithStances();
  room.phase = 'delivered';
  room.participants.A.stance = approvedDraft('A의 글');
  room.participants.B!.stance = approvedDraft('B의 글');
  return room;
}

/** B가 A의 번역('번역:A의 글')의 'A의' 부분에 대해 "더 얘기해 봐요"를 요청한 방. */
export function clarifyingRoom(status: 'awaiting_sender' | 'reviewing' = 'awaiting_sender'): Room {
  const room = deliveredRoom();
  room.participants.B!.clarification = {
    phrase: 'A의',
    question: '무슨 뜻이에요?',
    translatedQuestion: '번역된 질문',
    status,
    supplement:
      status === 'reviewing'
        ? {
            original: 'A의 보충',
            translation: { text: '번역:A의 보충', changes: [] },
            approved: false,
          }
        : null,
  };
  return room;
}
