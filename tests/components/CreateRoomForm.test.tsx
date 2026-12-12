// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { COPY } from '@/lib/copy';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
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
