import { ApiError } from '@/client/api';

export const btn =
  'min-h-11 w-full rounded-lg bg-foreground px-4 text-background font-medium disabled:opacity-50';
export const btnSub = 'min-h-11 w-full rounded-lg border border-foreground/30 px-4 font-medium disabled:opacity-50';
export const field = 'w-full rounded-lg border border-foreground/30 bg-transparent p-3';

/** 요청 실패를 화면 문구로. */
export function errorMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : 'internal';
  if (code === 'ai_unavailable') return '잠시 후 다시 시도해 주세요';
  if (code === 'not_found') return '방이 없거나 24시간이 지나 사라졌어요';
  return '문제가 생겼어요. 다시 시도해 주세요';
}
