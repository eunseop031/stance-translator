import { COPY } from '@/lib/copy';
import type { PartnerStage } from '@/domain/view';

const TEXT: Record<PartnerStage, string> = {
  not_joined: '상대를 기다리고 있어요',
  profile: '상대가 프로필을 쓰고 있어요',
  writing: COPY.otherIsOrganizing,
  done: '상대가 준비를 마쳤어요',
};

export function PartnerWaiting({ partnerStage }: { partnerStage: PartnerStage }) {
  return (
    <p role="status" className="py-8 text-center">
      {TEXT[partnerStage]}
    </p>
  );
}
