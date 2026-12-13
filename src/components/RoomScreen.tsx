'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { DEMO_SCRIPT } from '@/lib/ai/demo-script';
import { act, getToken, joinRoom, saveToken, ApiError } from '@/client/api';
import { useRoomView } from '@/client/useRoomView';
import { useDemo } from '@/client/useDemo';
import type { Action } from '@/domain/actions';
import { WaitingJoin } from './WaitingJoin';
import { ProfileForm } from './ProfileForm';
import { TextForm } from './TextForm';
import { PendingTranslation } from './PendingTranslation';
import { PartnerWaiting } from './PartnerWaiting';
import { MirrorReview } from './MirrorReview';
import { BlockedNotice } from './BlockedNotice';
import { Delivered } from './Delivered';
import { ClosedNotice } from './ClosedNotice';
import { StageSteps } from './StageSteps';
import { WaitingState } from './WaitingState';
import { COPY } from '@/lib/copy';
import { alertText, btn, screenTitle } from './ui';

const NOT_FOUND = '방이 없거나 24시간이 지나 사라졌어요';
const ROOM_FULL = '이미 두 사람이 입장한 방이에요';

/** 화면 제목과 한 줄 설명. */
function Intro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className={screenTitle}>{title}</h1>
      {children && <p className="text-[15px] leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

export function RoomScreen({ roomId }: { roomId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState(false);
  const demo = useDemo();
  const { view, error, setView } = useRoomView(roomId, token);

  useEffect(() => {
    // 토큰은 브라우저 저장소에만 있어 마운트 뒤에 읽는다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(getToken(roomId));
    setReady(true);
  }, [roomId]);

  if (!ready) return null;

  if (error === 'not_found' || joinError === 'not_found') {
    return (
      <p role="alert" className="py-12 text-center font-serif text-[20px] font-medium text-ink">
        {NOT_FOUND}
      </p>
    );
  }
  if (joinError === 'room_full') {
    return (
      <p role="alert" className="py-12 text-center font-serif text-[20px] font-medium text-ink">
        {ROOM_FULL}
      </p>
    );
  }

  if (!token || error === 'forbidden') {
    async function join() {
      setJoining(true);
      setJoinError(null);
      try {
        const res = await joinRoom(roomId);
        saveToken(roomId, res.token);
        setToken(res.token);
      } catch (e) {
        setJoinError(e instanceof ApiError ? e.code : 'internal');
      } finally {
        setJoining(false);
      }
    }
    return (
      <div className="flex flex-col gap-6">
        <Intro title="대화에 초대받았어요">
          각자 쓴 입장은 상대에게 들리는 말로 번역돼 전해져요. 보내기 전에 번역을 먼저 보여 드려요.
        </Intro>
        <div className="flex flex-col gap-3">
          {joinError && <p role="alert" className={alertText}>문제가 생겼어요. 다시 시도해 주세요</p>}
          <button className={btn} disabled={joining} onClick={() => void join()}>
            {joining ? COPY.joiningRoom : '입장하기'}
          </button>
        </div>
      </div>
    );
  }

  if (!view) return <WaitingState text="불러오는 중…" />;

  const run = async (action: Action) => {
    setView(await act(roomId, token, action));
  };
  const guarded = async (action: Action) => {
    setBusy(true);
    try {
      await run(action);
    } finally {
      setBusy(false);
    }
  };
  const script = DEMO_SCRIPT[view.me];

  let content: ReactNode;
  switch (view.stage) {
    case 'waiting_join':
      content = <WaitingJoin roomId={roomId} />;
      break;
    case 'profile':
      content = (
        <>
          <Intro title="먼저 나를 알려 주세요">상대의 글을 내게 맞춰 번역할 때 참고해요.</Intro>
          <ProfileForm
            demoProfile={demo ? script.profile : undefined}
            onSkip={() => run({ type: 'skipProfile' })}
            onSubmit={(p) => run({ type: 'submitProfile', hurtBy: p.hurtBy, hearWell: p.hearWell })}
          />
        </>
      );
      break;
    case 'waiting_translation':
      content = (
        <PendingTranslation
          pending={view.pending!}
          partnerDecided={view.partnerStage !== 'profile'}
          onRetry={(text) => run({ type: 'submitStance', text })}
        />
      );
      break;
    case 'waiting_review':
      content = <PartnerWaiting partnerStage={view.partnerStage} />;
      break;
    case 'write':
      content = (
        <>
          <Intro title="내 입장">
            거친 말도 괜찮아요. 상대에게 가기 전에 번역하고, 보내기 전에 먼저 보여 드려요.
          </Intro>
          <TextForm
            label="지금 하고 싶은 말을 그대로 적어 주세요"
            maxLength={1000}
            demoText={demo ? script.stance : undefined}
            onSubmit={(text) => run({ type: 'submitStance', text })}
          />
        </>
      );
      break;
    case 'review':
      if (!view.myDraft) return null;
      content = (
        <>
          <Intro title="말버릇 거울">무엇을 왜 바꿨는지 보고, 괜찮으면 승인해 주세요. 승인해야 상대에게 건너가요.</Intro>
          <MirrorReview
            draft={view.myDraft}
            busy={busy}
            onApprove={() => guarded({ type: 'approve' })}
            onRetranslate={() => guarded({ type: 'retranslate' })}
          />
        </>
      );
      break;
    case 'blocked':
      content = <BlockedNotice rewritesLeft={view.rewritesLeft} onRewrite={(text) => run({ type: 'submitStance', text })} />;
      break;
    case 'closed':
      content = <ClosedNotice />;
      break;
    case 'delivered':
      content = <Delivered view={view} act={run} />;
      break;
  }

  return (
    <div className="flex flex-col gap-8">
      <StageSteps stage={view.stage} />
      <div className="flex flex-col gap-6">{content}</div>
    </div>
  );
}
