// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ProgressNote } from '@/components/ProgressNote';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('message advances with elapsed time', () => {
  vi.useFakeTimers();
  render(<ProgressNote />);
  const status = screen.getByRole('status');
  expect(status.textContent).toContain('글을 읽고 있어요');
  act(() => vi.advanceTimersByTime(1500));
  expect(status.textContent).toContain('상대에게 잘 들리는 표현을 고르고 있어요');
  act(() => vi.advanceTimersByTime(2000));
  expect(status.textContent).toContain('바뀐 부분을 정리하고 있어요');
  act(() => vi.advanceTimersByTime(4500));
  expect(status.textContent).toContain('조금만 더 기다려 주세요');
});

test('unmount clears timers', () => {
  vi.useFakeTimers();
  const { unmount } = render(<ProgressNote />);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

test('bar is hidden for reduced motion', () => {
  render(<ProgressNote />);
  expect(screen.getByTestId('progress-bar').className).toContain('motion-reduce:hidden');
});
