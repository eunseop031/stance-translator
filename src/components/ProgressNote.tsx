'use client';

import { useEffect, useState } from 'react';
import { COPY } from '@/lib/copy';

// AI를 기다리는 동안만 마운트한다. 응답이 오면 부모가 언마운트해서 끝낸다.
export function ProgressNote() {
  const [step, setStep] = useState(0);
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    const timers = COPY.progress.map((p, i) => setTimeout(() => setStep(i), p.at));
    const frame = requestAnimationFrame(() => setFilled(true));
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-muted">
        {COPY.progress[step].text}
      </p>
      <div
        data-testid="progress-bar"
        className="h-1 overflow-hidden rounded-full bg-hairline motion-reduce:hidden"
      >
        <div
          className="h-full bg-accent transition-[width] duration-[6000ms] ease-out"
          style={{ width: filled ? '90%' : '0%' }}
        />
      </div>
    </div>
  );
}
