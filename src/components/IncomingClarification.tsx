'use client';
import { useState } from 'react';
import { DEMO_SCRIPT } from '@/lib/ai/demo-script';
import type { Action } from '@/domain/actions';
import type { RoomView } from '@/domain/view';
import { BlockedNotice } from './BlockedNotice';
import { MirrorReview } from './MirrorReview';
import { TextForm } from './TextForm';
import { alertText, btn, btnSub, errorMessage, eyebrow } from './ui';

interface Props {
  view: RoomView;
  incoming: NonNullable<RoomView['incoming']>;
  act: (action: Action) => Promise<void>;
  demo: boolean;
}

/** 상대가 짚은 구절과 질문에 답한다. */
export function IncomingClarification({ view, incoming, act, demo }: Props) {
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitSupplement = (text: string) => act({ type: 'submitSupplement', text });
  const guarded = async (action: Action) => {
    setBusy(true);
    setError(null);
    try {
      await act(action);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (incoming.myBlocked) {
    body = (
      <div className="flex flex-col gap-3">
        <BlockedNotice kind="supplement" rewritesLeft={view.rewritesLeft} onRewrite={submitSupplement} />
        <button type="button" className={btnSub} disabled={busy} onClick={() => void guarded({ type: 'declineClarification' })}>
          원래 표현 유지
        </button>
        {error && <p role="alert" className={alertText}>{error}</p>}
      </div>
    );
  } else if (incoming.status === 'reviewing' && incoming.draft) {
    body = (
      <MirrorReview
        draft={incoming.draft}
        busy={busy}
        onApprove={() => act({ type: 'approve' })}
        onRetranslate={(keepPhrase) => act({ type: 'retranslate', keepPhrase })}
      />
    );
  } else if (incoming.status === 'awaiting_sender') {
    body = writing ? (
      <TextForm
        label="직접 설명 쓰기"
        maxLength={1000}
        demoText={demo && view.me === 'A' ? DEMO_SCRIPT.A.supplement : undefined}
        onSubmit={submitSupplement}
      />
    ) : (
      <div className="flex flex-col gap-2">
        <button type="button" className={btn} disabled={busy} onClick={() => setWriting(true)}>
          직접 설명 쓰기
        </button>
        <button type="button" className={btnSub} disabled={busy} onClick={() => void guarded({ type: 'declineClarification' })}>
          원래 표현 유지
        </button>
        {error && <p role="alert" className={alertText}>{error}</p>}
      </div>
    );
  } else {
    body = null;
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-hairline bg-canvas p-5">
      <h2 className={eyebrow}>상대가 궁금해해요</h2>
      <p className="self-start rounded-sm bg-mark px-1 font-medium text-ink">{incoming.phrase}</p>
      <p className="text-body">{incoming.question}</p>
      {body}
    </section>
  );
}
