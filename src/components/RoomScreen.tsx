'use client';
import { useEffect, useState } from 'react';
import { DEMO_SCRIPT } from '@/lib/ai/demo-script';
import { act, getToken, joinRoom, saveToken, ApiError } from '@/client/api';
import { useRoomView } from '@/client/useRoomView';
import { useDemo } from '@/client/useDemo';
import type { Action } from '@/domain/actions';
import { WaitingJoin } from './WaitingJoin';
import { ProfileForm } from './ProfileForm';
import { TextForm } from './TextForm';
import { PartnerWaiting } from './PartnerWaiting';
import { MirrorReview } from './MirrorReview';
import { BlockedNotice } from './BlockedNotice';
import { ClosedNotice } from './ClosedNotice';
import { btn } from './ui';

const NOT_FOUND = '방이 없거나 24시간이 지나 사라졌어요';
const ROOM_FULL = '이미 두 사람이 입장한 방이에요';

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

  if (error === 'not_found' || joinError === 'not_found') return <p role="alert">{NOT_FOUND}</p>;
  if (joinError === 'room_full') return <p role="alert">{ROOM_FULL}</p>;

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
      <div className="flex flex-col gap-3">
        {joinError && <p role="alert">문제가 생겼어요. 다시 시도해 주세요</p>}
        <button className={btn} disabled={joining} onClick={() => void join()}>
          입장하기
        </button>
      </div>
    );
  }

  if (!view) return <p role="status">불러오는 중…</p>;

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

  switch (view.stage) {
    case 'waiting_join':
      return <WaitingJoin roomId={roomId} />;
    case 'profile':
      return (
        <ProfileForm
          demoProfile={demo ? script.profile : undefined}
          onSubmit={(p) => run({ type: 'submitProfile', hurtBy: p.hurtBy, hearWell: p.hearWell })}
        />
      );
    case 'waiting_profile':
      return <PartnerWaiting partnerStage={view.partnerStage} />;
    case 'write':
      return (
        <TextForm
          label="지금 하고 싶은 말을 그대로 적어 주세요"
          maxLength={1000}
          demoText={demo ? script.stance : undefined}
          onSubmit={(text) => run({ type: 'submitStance', text })}
        />
      );
    case 'review':
      if (!view.myDraft) return null;
      return (
        <MirrorReview
          draft={view.myDraft}
          busy={busy}
          onApprove={() => guarded({ type: 'approve' })}
          onRetranslate={(keepPhrase) => guarded({ type: 'retranslate', keepPhrase })}
        />
      );
    case 'blocked':
      return <BlockedNotice rewritesLeft={view.rewritesLeft} onRewrite={(text) => run({ type: 'submitStance', text })} />;
    case 'waiting_review':
      return <PartnerWaiting partnerStage={view.partnerStage} />;
    case 'closed':
      return <ClosedNotice />;
    default:
      // delivered, revealed는 이후 작업에서 구현한다
      return (
        <div className="rounded-lg border border-foreground/30 p-4 text-center">
          <p>준비 중</p>
          <p className="text-sm opacity-60">{view.stage}</p>
        </div>
      );
  }
}
