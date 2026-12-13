import type { RoomView } from '@/domain/view';

const STEPS = ['초대', '프로필', '입장', '전달'] as const;

const STEP_OF: Record<RoomView['stage'], number | null> = {
  waiting_join: 0,
  profile: 1,
  waiting_profile: 1,
  write: 2,
  review: 2,
  blocked: 2,
  waiting_review: 2,
  delivered: 3,
  revealed: 3,
  closed: null,
};

/** 방 화면 위의 진행 표시. */
export function StageSteps({ stage }: { stage: RoomView['stage'] }) {
  const current = STEP_OF[stage];
  if (current === null) return null;
  return (
    <ol aria-label="진행 단계" className="flex items-center gap-2">
      {STEPS.map((label, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'next';
        return (
          <li
            key={label}
            aria-current={state === 'now' ? 'step' : undefined}
            className="flex flex-1 flex-col gap-1.5"
          >
            <span
              aria-hidden
              className={`h-1 rounded-full ${state === 'now' ? 'bg-accent' : state === 'done' ? 'bg-accent/40' : 'bg-hairline'}`}
            />
            <span className={`text-[12px] font-medium ${state === 'now' ? 'text-ink' : 'text-muted'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
