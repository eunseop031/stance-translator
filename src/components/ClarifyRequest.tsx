'use client';
import { useState } from 'react';
import { COPY } from '@/lib/copy';
import { btn, btnSub, errorMessage, field } from './ui';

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
        <p className="rounded-lg border border-foreground/30 p-3">{phrase}</p>
        <p>{question}</p>
        <p>{COPY.talkMoreNotice}</p>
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
      <p className="font-medium">궁금한 구절을 눌러 고르세요</p>
      <p className="flex flex-wrap gap-1">
        {tokens.map((t, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={!!range && i >= range[0] && i <= range[1]}
            className="min-h-11 rounded border border-foreground/30 px-2 aria-pressed:bg-yellow-200 aria-pressed:text-black"
            onClick={() => pick(i)}
          >
            {t.word}
          </button>
        ))}
      </p>
      {tooLong && <p role="alert">구절은 {PHRASE_MAX}자까지 고를 수 있어요</p>}
      <label className="flex flex-col gap-2 font-medium">
        질문
        <textarea
          className={`${field} min-h-24 font-normal`}
          value={question}
          maxLength={QUESTION_MAX}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </label>
      {demo && (
        <button type="button" className={btnSub} onClick={fillDemo}>
          예시 채우기
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={btn} disabled={!canSubmit}>
        {COPY.talkMore}
      </button>
    </form>
  );
}
