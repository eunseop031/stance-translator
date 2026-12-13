import { ApiError } from '@/client/api';

// 공통 클래스. 규칙은 DESIGN.md "부품" 절.
const focusRing =
  'outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30 focus-visible:ring-offset-1 focus-visible:ring-offset-canvas';
const btnBase = `inline-flex min-h-11 w-full items-center justify-center rounded-lg px-5 py-2.5 font-medium leading-snug transition-colors duration-150 ${focusRing}`;

/** 주 버튼. 한 화면에 하나. */
export const btn = `${btnBase} text-[15px] bg-primary text-on-primary active:bg-primary-active disabled:bg-surface-strong disabled:text-muted`;
/** 보조 버튼. */
export const btnSub = `${btnBase} text-[15px] border border-hairline bg-canvas text-ink active:bg-surface-soft disabled:text-muted`;
/** 목록 안의 가벼운 행동(거울의 "내 뜻을 살려줘"). 글자만 코랄. */
export const btnText = `inline-flex min-h-11 items-center self-start rounded-lg text-left text-[14px] font-medium text-primary underline-offset-4 active:underline disabled:text-muted ${focusRing}`;
/** 시연용 "예시 채우기". 실제 행동과 헷갈리지 않게 점선으로. */
export const btnDemo = `${btnBase} border border-dashed border-hairline text-[13px] text-muted active:bg-surface-soft disabled:opacity-60`;

export const field =
  'w-full rounded-lg border border-hairline bg-canvas px-3.5 py-3 text-base leading-relaxed text-ink outline-none transition-[border-color,box-shadow] duration-150 focus:border-primary focus:ring-[3px] focus:ring-primary/15 disabled:opacity-60';
/** 입력칸 이름. */
export const fieldLabel = 'flex flex-col gap-2 text-[15px] font-medium text-ink';

/** 섹션 이름("상대가 전하는 말" 같은 작은 제목). */
export const eyebrow = 'text-[13px] font-medium text-muted';
/** 화면 제목. */
export const screenTitle = 'font-serif text-[22px] font-medium leading-snug tracking-[-0.01em] text-ink';

/** 상대에게 건너가는(건너온) 말을 담는 편지 카드. */
export const letterCard = 'flex flex-col gap-2 rounded-xl bg-surface-card p-5';
export const letterText = 'whitespace-pre-wrap font-serif text-[17px] leading-[1.8] text-ink';
/** 편지가 아닌 묶음. */
export const panel = 'flex flex-col gap-2 rounded-xl border border-hairline bg-canvas p-5';

export const alertText = 'text-[13px] font-medium text-error';
/** 거울과 구절 고르기에서 표시한 구절. */
export const markText = 'rounded-sm bg-mark px-0.5 text-ink';

/** 요청 실패를 화면 문구로. */
export function errorMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : 'internal';
  if (code === 'ai_unavailable') return '잠시 후 다시 시도해 주세요';
  if (code === 'not_found') return '방이 없거나 24시간이 지나 사라졌어요';
  return '문제가 생겼어요. 다시 시도해 주세요';
}
