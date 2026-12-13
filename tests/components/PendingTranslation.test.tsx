// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PendingTranslation } from '@/components/PendingTranslation';
import { PENDING_STALE_MS } from '@/domain/transitions';

afterEach(cleanup);

test('waiting pending shows notice without retry', () => {
  render(<PendingTranslation pending={{ original: '원문', failed: false }} partnerDecided={false} onRetry={vi.fn()} />);
  expect(screen.getByRole('status').textContent).toContain('상대가 프로필을 마치면 번역해서 보여 드릴게요');
  expect(screen.queryByRole('button')).toBeNull();
});

test('failed pending shows retry with same original', async () => {
  const onRetry = vi.fn(async () => {});
  render(<PendingTranslation pending={{ original: '원문', failed: true }} partnerDecided={false} onRetry={onRetry} />);
  expect(screen.getByText('번역하지 못했어요')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(onRetry).toHaveBeenCalledWith('원문'));
});

test('retry shows progress while running and error on failure', async () => {
  let reject!: (e: Error) => void;
  const onRetry = vi.fn(() => new Promise<void>((_, r) => (reject = r)));
  render(<PendingTranslation pending={{ original: '원문', failed: true }} partnerDecided={false} onRetry={onRetry} />);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('글을 읽고 있어요')).toBeTruthy();
  reject(new Error('x'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('글을 읽고 있어요')).toBeNull();
});

test('partner decided and not failed shows progress, then retry after 60s', async () => {
  vi.useFakeTimers();
  try {
    const onRetry = vi.fn(async () => {});
    render(<PendingTranslation pending={{ original: '원문', failed: false }} partnerDecided onRetry={onRetry} />);
    expect(screen.getByText('글을 읽고 있어요')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(PENDING_STALE_MS - 1);
    });
    expect(screen.queryByRole('button')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText('번역하지 못했어요')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(onRetry).toHaveBeenCalledWith('원문');
  } finally {
    vi.useRealTimers();
  }
});

test('unmounting clears the stale timer', () => {
  vi.useFakeTimers();
  try {
    const { unmount } = render(
      <PendingTranslation pending={{ original: '원문', failed: false }} partnerDecided onRetry={vi.fn()} />,
    );
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test('partner not decided shows no timer', () => {
  vi.useFakeTimers();
  try {
    render(<PendingTranslation pending={{ original: '원문', failed: false }} partnerDecided={false} onRetry={vi.fn()} />);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
