import { COPY } from '@/lib/copy';

export function ClosedNotice() {
  return (
    <p role="status" className="py-8 text-center text-lg font-medium">
      {COPY.roomClosed}
    </p>
  );
}
