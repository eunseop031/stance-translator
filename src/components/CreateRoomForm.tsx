'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { COPY } from '@/lib/copy';
import type { Hierarchy, RelationshipKind } from '@/domain/types';
import { createRoom, saveToken } from '@/client/api';
import { useDemo } from '@/client/useDemo';
import { btn, errorMessage, field } from './ui';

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
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">두 사람의 관계</legend>
        {KINDS.map((k) => (
          <label key={k.kind} className="flex min-h-11 items-center gap-3">
            <input type="radio" name="kind" checked={kind === k.kind} onChange={() => setKind(k.kind)} />
            {k.label}
          </label>
        ))}
        {needsLabel && (
          <input aria-label="관계 직접 입력" className={field} maxLength={30} value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)} />
        )}
      </fieldset>
      {needsHierarchy && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">위계</legend>
          {HIERARCHIES.map((h) => (
            <label key={h.value} className="flex min-h-11 items-center gap-3">
              <input type="radio" name="hierarchy" checked={hierarchy === h.value} onChange={() => setHierarchy(h.value)} />
              {h.label}
            </label>
          ))}
        </fieldset>
      )}
      <p className="text-sm opacity-70">{COPY.firstNotice}</p>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={btn} disabled={busy || (needsLabel && customLabel.trim() === '')}>
        방 만들기
      </button>
    </form>
  );
}
