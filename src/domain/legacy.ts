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

  return room as Room;
}
