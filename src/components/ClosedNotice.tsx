import { COPY } from '@/lib/copy';
import { WaitingState } from './WaitingState';

export function ClosedNotice() {
  return <WaitingState text={COPY.roomClosed} still />;
}
