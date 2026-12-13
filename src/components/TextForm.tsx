'use client';
import { useState } from 'react';
import { ProgressNote } from './ProgressNote';
import { alertText, btn, btnDemo, errorMessage, field, fieldLabel } from './ui';

interface Props {
  label: string;
  maxLength: number;
  onSubmit: (text: string) => Promise<void>;
  demoText?: string;
}

/** 입장 쓰기와 보충 설명에 함께 쓰는 입력 폼. */
export function TextForm({ label, maxLength, onSubmit, demoText }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(text);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className={fieldLabel}>
        {label}
        <textarea
          className={`${field} min-h-44 font-normal`}
          value={text}
          maxLength={maxLength}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <p className="-mt-1 text-right text-[13px] tabular-nums text-muted">
        {text.length}/{maxLength}
      </p>
      {demoText !== undefined && (
        <button type="button" className={btnDemo} disabled={busy} onClick={() => setText(demoText)}>
          예시 채우기
        </button>
      )}
      {error && <p role="alert" className={alertText}>{error}</p>}
      <button type="submit" className={btn} disabled={busy || text.trim() === ''}>
        {busy ? '번역하고 있어요…' : error ? '다시 시도' : '번역하기'}
      </button>
      {busy && <ProgressNote />}
    </form>
  );
}
