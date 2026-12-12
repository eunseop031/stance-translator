'use client';
import { DEMO_SCRIPT } from '@/lib/ai/demo-script';
import type { Action } from '@/domain/actions';
import type { RoomView } from '@/domain/view';
import { COPY } from '@/lib/copy';
import { useDemo } from '@/client/useDemo';
import { ClarifyRequest } from './ClarifyRequest';
import { IncomingClarification } from './IncomingClarification';
import { RevealPanel } from './RevealPanel';

/** 전달 화면. 원문이 공개된 뒤(revealed)에도 같은 화면에 원문을 더한다. */
export function Delivered({ view, act }: { view: RoomView; act: (action: Action) => Promise<void> }) {
  const demo = useDemo();
  const { received, sharedWant, myRequest, incoming } = view;

  return (
    <div className="flex flex-col gap-4">
      {received && (
        <section>
          <h2 className="text-sm font-medium opacity-60">상대가 전하는 말</h2>
          <p className="whitespace-pre-wrap font-medium">{received.text}</p>
        </section>
      )}
      {sharedWant !== null && (
        <section>
          <h2 className="text-sm font-medium opacity-60">{COPY.commonGround}</h2>
          <p>{sharedWant}</p>
        </section>
      )}
      {myRequest && (
        <section className="flex flex-col gap-1">
          <h2 className="text-sm font-medium opacity-60">내가 물어본 것</h2>
          <p className="font-medium">{myRequest.phrase}</p>
          <p>{myRequest.question}</p>
          {(myRequest.status === 'awaiting_sender' || myRequest.status === 'reviewing') && (
            <p role="status">상대가 설명을 쓰고 있어요</p>
          )}
          {myRequest.status === 'delivered' && myRequest.supplementText !== null && (
            <p className="whitespace-pre-wrap font-medium">{myRequest.supplementText}</p>
          )}
          {myRequest.status === 'declined' && <p>{COPY.supplementDeclined}</p>}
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
