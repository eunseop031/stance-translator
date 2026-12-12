// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MirrorReview } from '@/components/MirrorReview';
import { DEMO_RESPONSES, DEMO_SCRIPT, normalizeKey } from '@/lib/ai/demo-script';
import { ApiError } from '@/client/api';
import type { Draft } from '@/domain/types';

afterEach(cleanup);

const draft = (keepPhrases: string[] = []): Draft => ({
  original: DEMO_SCRIPT.A.stance,
  translation: DEMO_RESPONSES.translations[normalizeKey(DEMO_SCRIPT.A.stance)],
  keepPhrases,
  approved: false,
});

test('MirrorReview shows reasons and profile basis', () => {
  const { container } = render(
    <MirrorReview draft={draft()} onApprove={() => {}} onRetranslate={() => {}} busy={false} />,
  );
  expect(screen.getByText('내가 쓴 글')).toBeTruthy();
  expect(screen.getByText('상대에게 갈 번역')).toBeTruthy();
  expect(screen.getByText('바뀐 부분')).toBeTruthy();
  expect(screen.getByText(/"맨날" → 뺐어요\. /)).toBeTruthy();
  expect(screen.getByText(/"이기적이야" → "서운했어": /)).toBeTruthy();
  expect(screen.getByText('(상대 프로필: "성격을 지적받으면 마음이 닫혀요")')).toBeTruthy();
  expect([...container.querySelectorAll('mark')].map((m) => m.textContent)).toContain('이기적이야');
});

test('keep button calls onRetranslate with phrase', async () => {
  const onRetranslate = vi.fn();
  render(<MirrorReview draft={draft()} onApprove={() => {}} onRetranslate={onRetranslate} busy={false} />);
  fireEvent.click(screen.getByRole('button', { name: '"이기적이야" 부분은 내 뜻을 살려줘' }));
  expect(onRetranslate).toHaveBeenCalledWith('이기적이야');
  fireEvent.click(await screen.findByRole('button', { name: '다시 번역' }));
  expect(onRetranslate).toHaveBeenLastCalledWith();
});

test('kept phrase shows label instead of button; approve calls onApprove', () => {
  const onApprove = vi.fn();
  render(<MirrorReview draft={draft(['이기적이야'])} onApprove={onApprove} onRetranslate={() => {}} busy={false} />);
  expect(screen.queryByRole('button', { name: '"이기적이야" 부분은 내 뜻을 살려줘' })).toBeNull();
  expect(screen.getByText('내 뜻을 살렸어요')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '승인' }));
  expect(onApprove).toHaveBeenCalled();
});

test('externally busy disables all buttons', () => {
  render(<MirrorReview draft={draft()} onApprove={() => {}} onRetranslate={() => {}} busy />);
  for (const b of screen.getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);
});

test('retranslate pending shows label and disables all; approve pending does not show it', async () => {
  let release: () => void = () => {};
  const slow = () => new Promise<void>((r) => (release = r));
  const { rerender } = render(<MirrorReview draft={draft()} onApprove={slow} onRetranslate={() => {}} busy={false} />);
  fireEvent.click(screen.getByRole('button', { name: '승인' }));
  expect(screen.queryByText('번역하고 있어요…')).toBeNull();
  for (const b of screen.getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);
  release();
  await waitFor(() => expect((screen.getByRole('button', { name: '승인' }) as HTMLButtonElement).disabled).toBe(false));
  rerender(<MirrorReview draft={draft()} onApprove={() => {}} onRetranslate={slow} busy={false} />);
  fireEvent.click(screen.getByRole('button', { name: '다시 번역' }));
  expect(screen.getByText('번역하고 있어요…')).toBeTruthy();
  for (const b of screen.getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);
  release();
  await screen.findByRole('button', { name: '다시 번역' });
});

test('ai_unavailable shows retry message exactly', async () => {
  render(
    <MirrorReview draft={draft()} onApprove={() => Promise.reject(new ApiError('ai_unavailable'))} onRetranslate={() => {}} busy={false} />,
  );
  fireEvent.click(screen.getByRole('button', { name: '승인' }));
  expect((await screen.findByRole('alert')).textContent).toBe('잠시 후 다시 시도해 주세요');
});

test('failure keeps screen', async () => {
  const { rerender } = render(
    <MirrorReview draft={draft()} onApprove={() => {}} onRetranslate={() => {}} busy={false} />,
  );
  rerender(
    <MirrorReview
      draft={draft()}
      onApprove={() => {}}
      onRetranslate={() => Promise.reject(new Error('x'))}
      busy={false}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '다시 번역' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByText('상대에게 갈 번역')).toBeTruthy();
});

test('keep button hidden for phrases the server would reject', () => {
  const base = draft();
  const long = 'ㅋ'.repeat(101);
  const d: Draft = {
    ...base,
    original: `${base.original} ${long}`,
    translation: {
      ...base.translation,
      changes: [
        { original: '원문에 없는 구절', replacement: '다른 말', reason: 'r', profileBasis: null },
        { original: long, replacement: '다른 말', reason: 'r', profileBasis: null },
        { original: '   ', replacement: null, reason: 'r', profileBasis: null },
      ],
    },
  };
  render(<MirrorReview draft={d} onApprove={() => {}} onRetranslate={() => {}} busy={false} />);
  expect(screen.queryAllByRole('button', { name: /내 뜻을 살려줘/ })).toHaveLength(0);
});
