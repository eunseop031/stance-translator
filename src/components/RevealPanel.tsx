'use client';
import { useState } from 'react';
import type { RoomView } from '@/domain/view';
import { COPY } from '@/lib/copy';
import { btn, errorMessage } from './ui';

/** 원문 공개 동의와 공개된 원문. */
export function RevealPanel({ view, onConsent }: { view: RoomView; onConsent: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { reveal, revealed } = view;

  async function consent() {
    setBusy(true);
    setError(null);
    try {
      await onConsent();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (revealed) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium opacity-60">상대가 쓴 원문</h2>
        <p className="whitespace-pre-wrap">{revealed.partnerOriginal}</p>
        {revealed.partnerSupplementOriginal !== null && (
          <>
            <h2 className="text-sm font-medium opacity-60">상대가 쓴 설명 원문</h2>
            <p className="whitespace-pre-wrap">{revealed.partnerSupplementOriginal}</p>
          </>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2">
      {!reveal.myConsent && (
        <>
          <button type="button" className={btn} disabled={!reveal.canConsent || busy} onClick={() => void consent()}>
            {COPY.viewOriginal}
          </button>
          {!reveal.canConsent && <p className="text-sm opacity-70">설명이 오가는 중에는 원문을 열 수 없어요</p>}
        </>
      )}
      {reveal.myConsent && !reveal.partnerConsent && <p role="status">상대의 동의를 기다리고 있어요</p>}
      {!reveal.myConsent && reveal.partnerConsent && <p className="text-sm opacity-70">상대가 원문 보기에 동의했어요</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
