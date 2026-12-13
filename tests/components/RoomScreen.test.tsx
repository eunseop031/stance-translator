// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RoomScreen } from '@/components/RoomScreen';
import { TextForm } from '@/components/TextForm';
import { ApiError } from '@/client/api';

const store = new Map<string, string>();
const fetchMock = vi.fn();

beforeEach(() => {
  store.clear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

test('RoomScreen shows join button when no token', async () => {
  render(<RoomScreen roomId="r1" />);
  const button = await screen.findByRole('button', { name: '입장하기' });
  expect(fetchMock).not.toHaveBeenCalled();

  fetchMock.mockImplementation((url: string) =>
    url.endsWith('/join') ? json({ token: 'tok' }) : new Promise(() => {}),
  );
  fireEvent.click(button);
  await waitFor(() => expect(store.get('stance:token:r1')).toBe('tok'));
  expect(fetchMock.mock.calls[0][0]).toBe('/api/rooms/r1/join');
});

test('RoomScreen shows room_full message', async () => {
  fetchMock.mockImplementation(() => json({ error: 'room_full' }, 409));
  render(<RoomScreen roomId="r1" />);
  fireEvent.click(await screen.findByRole('button', { name: '입장하기' }));
  expect(await screen.findByText('이미 두 사람이 입장한 방이에요')).toBeTruthy();
});

test('TextForm keeps text after ai_unavailable', async () => {
  const onSubmit = vi.fn().mockRejectedValue(new ApiError('ai_unavailable'));
  render(<TextForm label="입장" maxLength={1000} onSubmit={onSubmit} />);
  const box = screen.getByLabelText('입장') as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: '내 입장' } });
  fireEvent.click(screen.getByRole('button', { name: '번역하기' }));
  expect(await screen.findByText('잠시 후 다시 시도해 주세요')).toBeTruthy();
  expect(box.value).toBe('내 입장');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
});

test('TextForm shows progress while translating', async () => {
  let resolve!: () => void;
  render(<TextForm label="글" maxLength={10} onSubmit={() => new Promise<void>((r) => (resolve = r))} />);
  fireEvent.change(screen.getByLabelText('글'), { target: { value: '안녕' } });
  fireEvent.click(screen.getByRole('button', { name: '번역하기' }));
  expect(await screen.findByText('글을 읽고 있어요')).toBeTruthy();
  await act(async () => resolve());
  expect(screen.queryByText('글을 읽고 있어요')).toBeNull();
});

test('join button says it is joining while busy', async () => {
  fetchMock.mockImplementation(() => new Promise(() => {}));
  render(<RoomScreen roomId="r1" />);
  fireEvent.click(await screen.findByRole('button', { name: '입장하기' }));
  const b = await screen.findByRole('button', { name: '들어가고 있어요…' });
  expect((b as HTMLButtonElement).disabled).toBe(true);
});
