// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WaitingJoin } from '@/components/WaitingJoin';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
});

async function copied(): Promise<string> {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<WaitingJoin roomId="r1" />);
  (await screen.findByRole('button', { name: '링크 복사' })).click();
  await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
  return (writeText.mock.calls[0] as unknown as [string])[0];
}

test('share link carries ?demo=1 when present', async () => {
  window.history.pushState({}, '', '/r/r1?demo=1');
  expect(await copied()).toMatch(/\/r\/r1\?demo=1$/);
});

test('share link has no query normally', async () => {
  expect(await copied()).toMatch(/\/r\/r1$/);
});
