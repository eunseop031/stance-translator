'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COPY } from '@/lib/copy';
import type { Hierarchy, RelationshipKind } from '@/domain/types';
import { createRoom, saveToken } from '@/client/api';
import { useDemo } from '@/client/useDemo';
import { alertText, btn, errorMessage, field } from './ui';

const KINDS: { kind: RelationshipKind; label: string }[] = [
  { kind: 'couple', label: '연인' },
  { kind: 'family', label: '가족' },
  { kind: 'friend', label: '친구' },
  { kind: 'coworker', label: '동료' },
  { kind: 'custom', label: '직접 입력' },
];
const HIERARCHIES: { value: Hierarchy; label: string }[] = [
  { value: 'A_senior', label: '내가 윗사람' },
  { value: 'B_senior', label: '상대가 윗사람' },
  { value: 'equal', label: '동등' },
];

/** 라디오를 칩으로 그린다. 입력은 화면에서만 감추고 라벨과 키보드 조작은 그대로 둔다. */
const chip =
  'relative flex min-h-11 cursor-pointer items-center rounded-full border border-hairline bg-canvas px-4 text-[15px] text-ink transition-colors duration-150 has-checked:border-ink has-checked:bg-ink has-checked:text-canvas has-focus-visible:ring-[3px] has-focus-visible:ring-primary/30';
const legend = 'mb-3 text-[15px] font-medium text-ink';

export function CreateRoomForm() {
  const router = useRouter();
  const demo = useDemo();
  const [kind, setKind] = useState<RelationshipKind>('couple');
  const [customLabel, setCustomLabel] = useState('');
  const [hierarchy, setHierarchy] = useState<Hierarchy>('equal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsHierarchy = kind === 'family' || kind === 'coworker';
  const needsLabel = kind === 'custom';

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { roomId, token } = await createRoom({
        relationship: { kind, customLabel: needsLabel ? customLabel.trim() : null },
        hierarchy: needsHierarchy ? hierarchy : null,
      });
      saveToken(roomId, token);
      router.push(demo ? `/r/${roomId}?demo=1` : `/r/${roomId}`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <fieldset>
        <legend className={legend}>두 사람의 관계</legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <label key={k.kind} className={chip}>
              <input type="radio" name="kind" className="sr-only" checked={kind === k.kind} onChange={() => setKind(k.kind)} />
              {k.label}
            </label>
          ))}
        </div>
        {needsLabel && (
          <input aria-label="관계 직접 입력" className={`${field} mt-3`} maxLength={30} value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)} />
        )}
      </fieldset>
      {needsHierarchy && (
        <fieldset>
          <legend className={legend}>위계</legend>
          <div className="flex flex-wrap gap-2">
            {HIERARCHIES.map((h) => (
              <label key={h.value} className={chip}>
                <input type="radio" name="hierarchy" className="sr-only" checked={hierarchy === h.value}
                  onChange={() => setHierarchy(h.value)} />
                {h.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex flex-col gap-3">
        {error && <p role="alert" className={alertText}>{error}</p>}
        <button type="submit" className={btn} disabled={busy || (needsLabel && customLabel.trim() === '')}>
          {busy ? COPY.creatingRoom : '방 만들기'}
        </button>
        <p className="text-center text-[13px] text-muted">{COPY.firstNotice}</p>
      </div>
    </form>
  );
}
