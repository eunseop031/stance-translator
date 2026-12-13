import type { Room } from '@/domain/types';

/**
 * 저장소에서 읽은 jsonb를 지금의 Room으로 바꾼다.
 * 옛 방은 24시간이면 사라지므로 DB를 옮기지 않고 읽을 때 고친다.
 * 우리 서버만 쓴 데이터라 입력 검증은 하지 않는다. 규칙을 더할 때는 아래에 한 줄씩 늘린다.
 */
export function upgradeRoom(raw: unknown): Room {
  const room = structuredClone(raw) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  // 원문 보기 제거: revealed 단계는 delivered로, 공개 동의 필드는 지운다
  if (room.phase === 'revealed') room.phase = 'delivered';
  for (const side of ['A', 'B']) delete room.participants?.[side]?.revealConsent;

  // 프로필 단계 합치기: profiling은 writing으로, 기다리는 원문 필드는 기본값을 채운다
  if (room.phase === 'profiling') room.phase = 'writing';
  for (const side of ['A', 'B']) {
    const p = room.participants?.[side];
    if (!p) continue;
    p.pendingOriginal = p.pendingOriginal ?? null;
    p.pendingFailed = p.pendingFailed ?? false;
    p.pendingSince = p.pendingSince ?? null;
  }

  // 질문 번역 확인: 옛 질문은 이미 상대에게 그대로 보였으므로 그 질문을 번역된 질문으로 본다
  for (const side of ['A', 'B']) {
    const p = room.participants?.[side];
    if (!p) continue;
    p.questionBlocked = p.questionBlocked ?? false;
    if (p.clarification) p.clarification.translatedQuestion = p.clarification.translatedQuestion ?? p.clarification.question;
  }

  return room as Room;
}
