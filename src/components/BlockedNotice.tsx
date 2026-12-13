'use client';
import { COPY } from '@/lib/copy';
import { TextForm } from './TextForm';
import { screenTitle } from './ui';

export function BlockedNotice({
  kind = 'stance',
  rewritesLeft,
  onRewrite,
}: {
  kind?: 'stance' | 'supplement' | 'question';
  rewritesLeft: number;
  onRewrite?: (text: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h2 className={screenTitle}>{kind === 'question' ? '이 질문은 전달하지 않았어요' : '이 글은 전달하지 않았어요'}</h2>
        <p className="text-[15px] leading-relaxed text-muted">힘든 마음이 크다면 아래에서 도움을 받을 수 있어요.</p>
      </div>
      <ul className="flex flex-col divide-y divide-hairline overflow-hidden rounded-xl border border-hairline">
        {COPY.hotlines.map(({ label, tel }) => (
          <li key={tel}>
            <a
              className="flex min-h-12 items-center justify-between bg-canvas px-5 py-3 font-medium text-ink outline-none transition-colors duration-150 active:bg-surface-soft focus-visible:bg-surface-soft"
              href={`tel:${tel}`}
            >
              {label}
              <span aria-hidden className="text-[13px] text-primary">
                전화
              </span>
            </a>
          </li>
        ))}
      </ul>
      {onRewrite && rewritesLeft > 0 && (
        <TextForm label={kind === 'supplement' ? '설명을 다시 적어 주세요' : '입장을 다시 적어 주세요'} maxLength={1000} onSubmit={onRewrite} />
      )}
    </div>
  );
}
