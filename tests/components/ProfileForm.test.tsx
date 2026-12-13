// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileForm } from '@/components/ProfileForm';

afterEach(cleanup);

test('skip calls onSkip', async () => {
  const onSkip = vi.fn(async () => {});
  render(<ProfileForm onSubmit={vi.fn()} onSkip={onSkip} />);
  fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
  await waitFor(() => expect(onSkip).toHaveBeenCalled());
});

test('skip failure shows error and re-enables', async () => {
  const onSkip = vi.fn(async () => {
    throw new Error('x');
  });
  render(<ProfileForm onSubmit={vi.fn()} onSkip={onSkip} />);
  fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect((screen.getByRole('button', { name: '건너뛰기' }) as HTMLButtonElement).disabled).toBe(false);
});
