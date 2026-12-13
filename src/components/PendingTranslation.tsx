'use client';
import { useEffect, useState } from 'react';
import { PENDING_STALE_MS } from '@/domain/transitions';
import { COPY } from '@/lib/copy';
import { ProgressNote } from './ProgressNote';
import { WaitingState } from './WaitingState';
import { alertText, btn, errorMessage } from './ui';

interface Props {
  pending: { original: string; failed: boolean };
  /** 상대가 프로필을 정했는가. 정했다면 번역이 돌고 있는 중이다. */
  partnerDecided: boolean;
  onRetry: (original: string) => Promise<void>;
}

/** 상대 프로필 전에 쓴 원문이 번역을 기다리는 화면. 번역이 실패했을 때만 다시 시도할 수 있다. */
export function PendingTranslation({ pending, partnerDecided, onRetry }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  // 번역이 돌고 있다고 보이는 동안만 잰다. 서버가 실패 표시도 못 남기고 멈췄다면 다시 시도할 수 있게 한다
  const running = !pending.failed && partnerDecided;
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setStale(true), PENDING_STALE_MS);
    return () => clearTimeout(t);
  }, [running]);

  if (!pending.failed && !(running && stale)) {
    return partnerDecided ? <ProgressNote /> : <WaitingState text={COPY.waitingTranslation} />;
  }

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
