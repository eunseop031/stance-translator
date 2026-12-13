'use client';
import { useState } from 'react';
import { COPY } from '@/lib/copy';
import { ProgressNote } from './ProgressNote';
import { WaitingState } from './WaitingState';
import { alertText, btn, errorMessage } from './ui';

interface Props {
  pending: { original: string; failed: boolean };
  onRetry: (original: string) => Promise<void>;
}

/** 상대 프로필 전에 쓴 원문이 번역을 기다리는 화면. 번역이 실패했을 때만 다시 시도할 수 있다. */
export function PendingTranslation({ pending, onRetry }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!pending.failed) return <WaitingState text={COPY.waitingTranslation} />;

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      await onRetry(pending.original);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] leading-relaxed text-ink">{COPY.translationFailed}</p>
      {error && <p role="alert" className={alertText}>{error}</p>}
      <button type="button" className={btn} disabled={busy} onClick={() => void retry()}>
        {COPY.retry}
      </button>
      {busy && <ProgressNote />}
    </div>
  );
}
