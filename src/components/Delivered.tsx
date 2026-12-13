'use client';
import { DEMO_SCRIPT } from '@/lib/ai/demo-script';
import type { Action } from '@/domain/actions';
import type { RoomView } from '@/domain/view';
import { COPY } from '@/lib/copy';
import { useDemo } from '@/client/useDemo';
import { ClarifyRequest } from './ClarifyRequest';
import { IncomingClarification } from './IncomingClarification';
import { RevealPanel } from './RevealPanel';
import { eyebrow, letterCard, letterText, panel, screenTitle } from './ui';

/** 전달 화면. 원문이 공개된 뒤(revealed)에도 같은 화면에 원문을 더한다. */
export function Delivered({ view, act }: { view: RoomView; act: (action: Action) => Promise<void> }) {
  const demo = useDemo();
  const { received, sharedWant, myRequest, incoming } = view;

  return (
    <div className="flex flex-col gap-5">
      {received && <h1 className={screenTitle}>상대의 말이 도착했어요</h1>}
      {received && (
        <section className={letterCard}>
          <h2 className={eyebrow}>상대가 전하는 말</h2>
          <p className={letterText}>{received.text}</p>
        </section>
      )}
      {sharedWant !== null && (
        <section className="flex flex-col gap-2 rounded-r-xl border-l-[3px] border-accent bg-surface-soft py-4 pr-5 pl-[17px]">
          <h2 className={eyebrow}>{COPY.commonGround}</h2>
          <p className="font-serif text-[17px] font-medium leading-relaxed text-ink">{sharedWant}</p>
        </section>
      )}
      {myRequest && (
        <section className={panel}>
          <h2 className={eyebrow}>내가 물어본 것</h2>
          <p className="font-medium text-ink">{myRequest.phrase}</p>
          <p className="text-body">{myRequest.question}</p>
          {(myRequest.status === 'awaiting_sender' || myRequest.status === 'reviewing') && (
            <p role="status" className="flex items-center gap-2 text-[13px] font-medium text-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-accent motion-safe:animate-breathe" />
              상대가 설명을 쓰고 있어요
            </p>
          )}
          {myRequest.status === 'delivered' && myRequest.supplementText !== null && (
            <p className={`${letterText} mt-2 border-t border-hairline pt-3`}>{myRequest.supplementText}</p>
          )}
          {myRequest.status === 'declined' && <p className="text-[15px] text-muted">{COPY.supplementDeclined}</p>}
        </section>
      )}
      {incoming && <IncomingClarification view={view} incoming={incoming} act={act} demo={demo} />}
      {received && !myRequest && view.stage !== 'revealed' && (
        <ClarifyRequest
          receivedText={received.text}
          demo={demo && view.me === 'B' ? DEMO_SCRIPT.B.clarification : undefined}
          onSubmit={(phrase, question) => act({ type: 'requestClarification', phrase, question })}
        />
      )}
      <RevealPanel view={view} onConsent={() => act({ type: 'consentReveal' })} />
    </div>
  );
}
