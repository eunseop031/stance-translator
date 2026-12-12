// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useRoomView } from '@/client/useRoomView';
import type { RoomView } from '@/domain/view';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const viewOf = (stage: string) => ({ roomId: 'r1', stage }) as unknown as RoomView;

test('a slow fetch that resolves after setView does not overwrite the newer view', async () => {
  let resolveFetch!: (r: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => (resolveFetch = r))));
  const { result } = renderHook(() => useRoomView('r1', 'tok'));

  act(() => result.current.setView(viewOf('write')));
  await act(async () => {
    resolveFetch(new Response(JSON.stringify(viewOf('profile'))));
    await new Promise((r) => setTimeout(r, 10));
  });
  expect(result.current.view?.stage).toBe('write');
});

test('stops polling after not_found', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })));
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(() => useRoomView('r1', 'tok'));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(result.current.error).toBe('not_found');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

test('a fetch slower than the poll interval still gets applied', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(
    () => new Promise<Response>((r) => setTimeout(() => r(new Response(JSON.stringify(viewOf('profile')))), 6000)),
  );
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(() => useRoomView('r1', 'tok'));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6500);
  });
  expect(result.current.view?.stage).toBe('profile');
  vi.useRealTimers();
});
