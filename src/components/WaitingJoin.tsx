'use client';
import { useState } from 'react';
import { useDemo } from '@/client/useDemo';
import { btn, btnSub } from './ui';

export function WaitingJoin({ roomId }: { roomId: string }) {
  const demo = useDemo();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const link = () => `${window.location.origin}/r/${roomId}${demo ? '?demo=1' : ''}`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      setCopyFailed(false);
      setCopied(true);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="py-4 text-center">상대를 기다리고 있어요. 링크를 보내 주세요.</p>
      <button className={btn} onClick={() => void copy()}>
        {copied ? '복사했어요' : '링크 복사'}
      </button>
      {copyFailed && <p role="alert">복사하지 못했어요. 주소창의 링크를 직접 복사해 주세요</p>}
      {canShare && (
        <button className={btnSub} onClick={() => void navigator.share({ url: link() }).catch(() => {})}>
          공유
        </button>
      )}
    </div>
  );
}
