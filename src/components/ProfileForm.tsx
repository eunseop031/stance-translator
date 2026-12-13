'use client';
import { useState } from 'react';
import { COPY } from '@/lib/copy';
import type { Profile } from '@/domain/types';
import { alertText, btn, btnDemo, btnSub, errorMessage, field, fieldLabel } from './ui';

interface Props {
  onSubmit: (profile: Profile) => Promise<void>;
  onSkip: () => Promise<void>;
  demoProfile?: Profile;
}

export function ProfileForm({ onSubmit, onSkip, demoProfile }: Props) {
  const [hurtBy, setHurtBy] = useState('');
  const [hearWell, setHearWell] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(() => onSubmit({ hurtBy, hearWell }));
      }}
    >
      <label className={fieldLabel}>
        {COPY.profileHurtBy}
        <textarea className={`${field} min-h-24 font-normal`} value={hurtBy} maxLength={200} disabled={busy}
          onChange={(e) => setHurtBy(e.target.value)} />
      </label>
      <label className={fieldLabel}>
        {COPY.profileHearWell}
        <textarea className={`${field} min-h-24 font-normal`} value={hearWell} maxLength={200} disabled={busy}
          onChange={(e) => setHearWell(e.target.value)} />
      </label>
      {demoProfile && (
        <button type="button" className={btnDemo} disabled={busy}
          onClick={() => { setHurtBy(demoProfile.hurtBy); setHearWell(demoProfile.hearWell); }}>
          예시 채우기
        </button>
      )}
      {error && <p role="alert" className={alertText}>{error}</p>}
      <button type="submit" className={btn} disabled={busy || hurtBy.trim() === '' || hearWell.trim() === ''}>
        다음
      </button>
      <button type="button" className={btnSub} disabled={busy} onClick={() => void submit(onSkip)}>
        {COPY.skipProfile}
      </button>
    </form>
  );
}
