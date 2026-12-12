'use client';
import { useState } from 'react';
import { btn, btnSub } from './ui';

export function WaitingJoin({ roomId }: { roomId: string }) {
  const [copied, setCopied] = useState(false);
  const link = () => `${window.location.origin}/r/${roomId}`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    await navigator.clipboard.writeText(link());
    setCopied(true);
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="py-4 text-center">상대를 기다리고 있어요. 링크를 보내 주세요.</p>
      <button className={btn} onClick={() => void copy()}>
        {copied ? '복사했어요' : '링크 복사'}
      </button>
      {canShare && (
        <button className={btnSub} onClick={() => void navigator.share({ url: link() }).catch(() => {})}>
          공유
        </button>
      )}
    </div>
  );
}
