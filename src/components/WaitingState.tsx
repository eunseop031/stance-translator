import type { ReactNode } from 'react';

/** 기다림, 불러오기, 닫힘 같은 한 줄 상태 화면. */
export function WaitingState({ text, children, still = false }: { text: string; children?: ReactNode; still?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <span
        aria-hidden
        className={`size-2.5 rounded-full bg-accent ${still ? '' : 'motion-safe:animate-breathe'}`}
      />
      <p role="status" className="font-serif text-[20px] font-medium leading-snug text-ink">
        {text}
      </p>
      {children}
    </div>
  );
}
