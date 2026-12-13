'use client';
import { useState } from 'react';
import { COPY } from '@/lib/copy';
import { splitSentences } from '@/lib/sentences';
import { BlockedNotice } from './BlockedNotice';
import { ProgressNote } from './ProgressNote';
import { alertText, btn, btnDemo, btnSub, errorMessage, field, fieldLabel, markText } from './ui';

interface Props {
  receivedText: string;
  /** 번역된 질문을 확인하는 중이면 값이 있다. question은 번역본이다. */
  draft: { phrase: string; question: string } | null;
  blocked: boolean;
  rewritesLeft: number;
  onDraft: (phrase: string, question: string) => Promise<void>;
  onSend: () => Promise<void>;
  onDiscard: () => Promise<void>;
  demo?: { phrase: string; question: string };
}

const QUESTION_MAX = 200;

/** 받은 글에서 문장 하나를 골라 질문한다. 질문은 번역본을 확인한 뒤에 보낸다. */
export function ClarifyRequest({ receivedText, draft, blocked, onDraft, onSend, onDiscard, demo }: Props) {
  const sentences = splitSentences(receivedText);
  const [open, setOpen] = useState(draft !== null || blocked);
  const [picked, setPicked] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canDraft = picked !== null && question.trim() !== '';

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className={btnSub} onClick={() => setOpen(true)}>
        {COPY.talkMore}
      </button>
    );
  }

  if (draft) {
    return (
      <div className="flex flex-col gap-3">
        <p className="self-start"><mark className={markText}>{draft.phrase}</mark></p>
        <h3 className="text-[15px] font-medium text-ink">{COPY.deliveredAs}</h3>
        <p className="text-body">{draft.question}</p>
        <p className="text-[13px] text-muted">{COPY.talkMoreNotice}</p>
        {error && <p role="alert" className={alertText}>{error}</p>}
        <div className="flex gap-2">
          <button type="button" className={btn} disabled={busy} onClick={() => void run(onSend)}>
            {COPY.send}
          </button>
          <button type="button" className={btnSub} disabled={busy} onClick={() => void run(onDiscard)}>
            {COPY.rewrite}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (canDraft && !busy) void run(() => onDraft(picked, question));
      }}
    >
      {blocked && <BlockedNotice kind="question" rewritesLeft={0} />}
      <p className="text-[15px] font-medium text-ink">궁금한 문장을 눌러 고르세요</p>
      <div className="flex flex-col gap-1">
        {sentences.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={picked === s}
            className="min-h-11 rounded-md border border-hairline bg-canvas px-2.5 py-2 text-left font-serif text-[16px] text-ink transition-colors duration-150 outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30 aria-pressed:border-transparent aria-pressed:bg-mark"
            onClick={() => setPicked((p) => (p === s ? null : s))}
          >
            {s}
          </button>
        ))}
      </div>
      <label className={fieldLabel}>
        질문
        <textarea
          className={`${field} min-h-24 font-normal`}
          value={question}
          maxLength={QUESTION_MAX}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </label>
      {demo && (
        <button
          type="button"
          className={btnDemo}
          onClick={() => {
            setPicked(sentences.find((s) => s === demo.phrase) ?? null);
            setQuestion(demo.question);
          }}
        >
          예시 채우기
        </button>
      )}
      {error && <p role="alert" className={alertText}>{error}</p>}
      {busy && <ProgressNote />}
      <button type="submit" className={btn} disabled={!canDraft || busy}>
        {COPY.tryTranslate}
      </button>
    </form>
  );
}
