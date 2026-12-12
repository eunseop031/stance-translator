'use client';
import { COPY } from '@/lib/copy';
import { TextForm } from './TextForm';

const TEL = ['1366', '109', '112'];

export function BlockedNotice({ rewritesLeft, onRewrite }: { rewritesLeft: number; onRewrite: (text: string) => Promise<void> }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-medium">이 글은 전달하지 않았어요</h2>
      <p>힘든 마음이 크다면 아래에서 도움을 받을 수 있어요.</p>
      <ul className="flex flex-col gap-2">
        {COPY.hotlines.map((label, i) => (
          <li key={label}>
            <a className="block min-h-11 rounded-lg border border-foreground/30 px-4 py-3 font-medium" href={`tel:${TEL[i]}`}>
              {label}
            </a>
          </li>
        ))}
      </ul>
      {rewritesLeft > 0 && (
        <TextForm label="입장을 다시 적어 주세요" maxLength={1000} onSubmit={onRewrite} />
      )}
    </div>
  );
}
