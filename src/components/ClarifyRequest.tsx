'use client';
import { useState } from 'react';
import { COPY } from '@/lib/copy';
import { alertText, btn, btnDemo, btnSub, errorMessage, field, fieldLabel, markText } from './ui';

interface Props {
  receivedText: string;
  onSubmit: (phrase: string, question: string) => Promise<void> | void;
  demo?: { phrase: string; question: string };
}

const PHRASE_MAX = 100;
const QUESTION_MAX = 200;

/** 공백으로 나눈 어절과 받은 글 안의 위치. */
function tokenize(text: string): { word: string; start: number; end: number }[] {
  return [...text.matchAll(/\S+/g)].map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
}

/** 받은 번역문에서 구절을 골라 질문을 보낸다. 보내기 전에 안내를 한 번 더 보여 준다. */
export function ClarifyRequest({ receivedText, onSubmit, demo }: Props) {
  const tokens = tokenize(receivedText);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [question, setQuestion] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phrase = range ? receivedText.slice(tokens[range[0]].start, tokens[range[1]].end) : '';
  const tooLong = phrase.length > PHRASE_MAX;
  const canSubmit = phrase !== '' && !tooLong && question.trim() !== '';

  function pick(i: number) {
    setRange((r) => {
      if (!r || (i >= r[0] && i <= r[1])) return [i, i];
      return [Math.min(r[0], i), Math.max(r[1], i)];
    });
  }

  function fillDemo() {
    if (!demo) return;
    const start = receivedText.indexOf(demo.phrase);
    if (start >= 0) {
      const lo = tokens.findIndex((t) => t.end > start);
      const hi = tokens.findIndex((t) => t.end >= start + demo.phrase.length);
      if (lo >= 0 && hi >= 0) setRange([lo, hi]);
    }
    setQuestion(demo.question);
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(phrase, question);
    } catch (e) {
      setError(errorMessage(e));
      setConfirming(false);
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

  if (confirming) {
    return (
      <div className="flex flex-col gap-3">
        <p className="self-start"><mark className={markText}>{phrase}</mark></p>
        <p className="text-body">{question}</p>
        <p className="text-[13px] text-muted">{COPY.talkMoreNotice}</p>
        <div className="flex gap-2">
          <button type="button" className={btn} disabled={busy} onClick={() => void send()}>
            확인
          </button>
          <button type="button" className={btnSub} disabled={busy} onClick={() => setConfirming(false)}>
            취소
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
        if (canSubmit) setConfirming(true);
      }}
    >
      <p className="text-[15px] font-medium text-ink">궁금한 구절을 눌러 고르세요</p>
      <p className="flex flex-wrap gap-1">
        {tokens.map((t, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={!!range && i >= range[0] && i <= range[1]}
            className="min-h-11 rounded-md border border-hairline bg-canvas px-2.5 font-serif text-[16px] text-ink transition-colors duration-150 outline-none focus-visible:ring-[3px] focus-visible:ring-primary/30 aria-pressed:border-transparent aria-pressed:bg-mark"
            onClick={() => pick(i)}
          >
            {t.word}
          </button>
        ))}
      </p>
      {tooLong && <p role="alert" className={alertText}>구절은 {PHRASE_MAX}자까지 고를 수 있어요</p>}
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
        <button type="button" className={btnDemo} onClick={fillDemo}>
          예시 채우기
        </button>
      )}
      {error && <p role="alert" className={alertText}>{error}</p>}
      <button type="submit" className={btn} disabled={!canSubmit}>
        {COPY.talkMore}
      </button>
    </form>
  );
}
