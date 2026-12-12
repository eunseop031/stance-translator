import { afterEach, expect, test, vi } from 'vitest';
import { createBroadcastNotifier } from '@/server/notify';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('broadcasts an empty changed event to the room topic', async () => {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 202 }));
  vi.stubGlobal('fetch', fetchMock);
  await createBroadcastNotifier('https://x.supabase.co', 'svc-key')('room-1');

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('https://x.supabase.co/realtime/v1/api/broadcast');
  expect(init.method).toBe('POST');
  expect(init.headers).toMatchObject({
    apikey: 'svc-key',
    Authorization: 'Bearer svc-key',
    'Content-Type': 'application/json',
  });
  expect(JSON.parse(init.body as string)).toEqual({
    messages: [{ topic: 'room:room-1', event: 'changed', payload: {} }],
  });
});

test('throws when the broadcast is rejected', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 401 })));
  await expect(createBroadcastNotifier('https://x.supabase.co', 'k')('room-1')).rejects.toThrow(/401/);
});
