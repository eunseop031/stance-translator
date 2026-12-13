import { COPY } from '@/lib/copy';
import type { PartnerStage } from '@/domain/view';
import { WaitingState } from './WaitingState';

const TEXT: Record<PartnerStage, string> = {
  not_joined: '상대를 기다리고 있어요',
  profile: '상대가 프로필을 쓰고 있어요',
  writing: COPY.otherIsOrganizing,
  done: '상대가 준비를 마쳤어요',
};

export function PartnerWaiting({ partnerStage }: { partnerStage: PartnerStage }) {
  return (
    <WaitingState text={TEXT[partnerStage]} still={partnerStage === 'done'}>
      <p className="text-[15px] text-muted">이 화면은 저절로 넘어가요</p>
    </WaitingState>
  );
}
