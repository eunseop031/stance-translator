'use client';
import { useState } from 'react';
import type { Change, Draft } from '@/domain/types';
import { COPY } from '@/lib/copy';
import { segmentByPhrases } from '@/lib/highlight';
import { alertText, btn, btnSub, btnText, errorMessage, eyebrow, letterCard, letterText, markText, panel } from './ui';

interface Props {
  draft: Draft;
  onApprove: () => void | Promise<void>;
  onRetranslate: (keepPhrase?: string) => void | Promise<void>;
  busy: boolean;
}

function changeLine(c: Change): string {
  return c.replacement === null
    ? `"${c.original}" → 뺐어요. ${c.reason}`
    : `"${c.original}" → "${c.replacement}": ${c.reason}`;
}

/** 말버릇 거울. 입장 검토와 보충 설명 검토에 함께 쓴다. */
export function MirrorReview({ draft, onApprove, onRetranslate, busy }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<null | 'approve' | 'retranslate'>(null);
  const disabled = busy || pending !== null;
  // 서버가 거절할 구절(원문에 없거나 길이 범위 밖)에는 버튼을 보이지 않는다
  const canKeep = (phrase: string) => {
    const len = phrase.trim().length;
    return draft.original.includes(phrase) && len >= 1 && len <= 100;
  };
  const { changes } = draft.translation;

  async function run(kind: 'approve' | 'retranslate', fn: () => void | Promise<void>) {
    setError(null);
    setPending(kind);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section className={panel}>
        <h2 className={eyebrow}>내가 쓴 글</h2>
        <p className="whitespace-pre-wrap text-body">
          {segmentByPhrases(
            draft.original,
            changes.map((c) => c.original),
          ).map((s, i) =>
            s.marked ? (
              <mark key={i} className={markText}>
                {s.text}
              </mark>
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )}
        </p>
      </section>
      <section className={letterCard}>
        <h2 className={eyebrow}>상대에게 갈 번역</h2>
        <p className={letterText}>{draft.translation.text}</p>
      </section>
      {changes.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className={eyebrow}>바뀐 부분</h2>
          <ul className="flex flex-col divide-y divide-hairline">
            {changes.map((c, i) => (
              <li key={`${i}:${c.original}`} className="flex flex-col gap-1 py-4 text-[15px] leading-relaxed">
                <p className="text-ink">{changeLine(c)}</p>
                {c.profileBasis && <p className="text-[13px] text-muted">{COPY.profileBasis(c.profileBasis)}</p>}
                {draft.keepPhrases.includes(c.original) ? (
                  <p className="mt-1 text-[13px] font-medium text-primary">내 뜻을 살렸어요</p>
                ) : canKeep(c.original) ? (
                  <button
                    type="button"
                    className={btnText}
                    disabled={disabled}
                    onClick={() => void run('retranslate', () => onRetranslate(c.original))}
                  >
                    {COPY.keepMyMeaning(c.original)}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && <p role="alert" className={alertText}>{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={disabled} onClick={() => void run('approve', onApprove)}>
          {COPY.approve}
        </button>
        <button type="button" className={btnSub} disabled={disabled} onClick={() => void run('retranslate', () => onRetranslate())}>
          {pending === 'retranslate' ? '번역하고 있어요…' : COPY.retranslate}
        </button>
      </div>
    </div>
  );
}
