// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { COPY } from '@/lib/copy';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
import { CreateRoomForm } from '@/components/CreateRoomForm';

afterEach(cleanup);

async function pick(label: string) {
  (await screen.findByLabelText(label)).click();
}

test('CreateRoomForm asks hierarchy only for family and coworker', async () => {
  render(<CreateRoomForm />);
  expect(screen.queryByLabelText('내가 윗사람')).toBeNull();
  await pick('가족');
  expect(await screen.findByLabelText('내가 윗사람')).toBeTruthy();
  await pick('친구');
  expect(screen.queryByLabelText('내가 윗사람')).toBeNull();
  await pick('동료');
  expect(await screen.findByLabelText('상대가 윗사람')).toBeTruthy();
  expect(screen.getByLabelText('동등')).toBeTruthy();
});

test('CreateRoomForm shows the AI disclaimer', () => {
  render(<CreateRoomForm />);
  expect(screen.getByText(COPY.firstNotice)).toBeTruthy();
});

test('CreateRoomForm carries ?demo=1 into the room URL', async () => {
  window.history.pushState({}, '', '/?demo=1');
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ roomId: 'r9', token: 't' })))));
  render(<CreateRoomForm />);
  (await screen.findByRole('button', { name: '방 만들기' })).click();
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/r/r9?demo=1'));
  window.history.pushState({}, '', '/');
  vi.unstubAllGlobals();
});

test('CreateRoomForm omits demo query normally', async () => {
  push.mockClear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ roomId: 'r9', token: 't' })))));
  render(<CreateRoomForm />);
  (await screen.findByRole('button', { name: '방 만들기' })).click();
  await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/r/r9'));
  vi.unstubAllGlobals();
});

test('create button says it is creating while busy', async () => {
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  render(<CreateRoomForm />);
  (await screen.findByRole('button', { name: '방 만들기' })).click();
  const b = await screen.findByRole('button', { name: '방을 만들고 있어요…' });
  expect((b as HTMLButtonElement).disabled).toBe(true);
  vi.unstubAllGlobals();
});
