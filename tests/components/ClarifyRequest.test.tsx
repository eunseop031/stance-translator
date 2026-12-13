// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ClarifyRequest } from '@/components/ClarifyRequest';

afterEach(cleanup);

const text = '요즘 바빠. 그래서 못 했어? 미안해!';
const props = () => ({
  receivedText: text, draft: null, blocked: false, rewritesLeft: 3,
  onDraft: vi.fn(async () => {}), onSend: vi.fn(async () => {}), onDiscard: vi.fn(async () => {}),
});
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

test('picks exactly one sentence and drafts', async () => {
  const p = props();
  render(<ClarifyRequest {...p} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '요즘 바빠.' }));
  fireEvent.click(screen.getByRole('button', { name: '그래서 못 했어?' }));
  expect(pressed('요즘 바빠.')).toBe('false');
  expect(pressed('그래서 못 했어?')).toBe('true');
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '왜?' } });
  fireEvent.click(screen.getByRole('button', { name: '번역해 보기' }));
  await waitFor(() => expect(p.onDraft).toHaveBeenCalledWith('그래서 못 했어?', '왜?'));
});

test('pressing the picked sentence again clears it', () => {
  render(<ClarifyRequest {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  const s = screen.getByRole('button', { name: '미안해!' });
  fireEvent.click(s); fireEvent.click(s);
  expect(s.getAttribute('aria-pressed')).toBe('false');
  expect((screen.getByRole('button', { name: '번역해 보기' }) as HTMLButtonElement).disabled).toBe(true);
});

test('confirm shows the translated question and sends or rewrites', async () => {
  const p = { ...props(), draft: { phrase: '미안해!', question: '번역된 질문' } };
  render(<ClarifyRequest {...p} />);
  expect(screen.getByText('상대에게는 이렇게 전해져요')).toBeTruthy();
  expect(screen.getByText('번역된 질문')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
  await waitFor(() => expect(p.onSend).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: '고쳐 쓰기' }));
  await waitFor(() => expect(p.onDiscard).toHaveBeenCalled());
});

test('rewrite keeps the typed question and picked sentence', () => {
  const p = props();
  const { rerender } = render(<ClarifyRequest {...p} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '미안해!' }));
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '내 질문' } });
  rerender(<ClarifyRequest {...p} draft={{ phrase: '미안해!', question: '번역본' }} />);
  rerender(<ClarifyRequest {...p} draft={null} />);
  expect((screen.getByLabelText('질문') as HTMLTextAreaElement).value).toBe('내 질문');
  expect(pressed('미안해!')).toBe('true');
});

test('blocked question shows notice and the form again', () => {
  render(<ClarifyRequest {...props()} blocked />);
  expect(screen.getByText('이 질문은 전달하지 않았어요')).toBeTruthy();
  expect(screen.getByRole('button', { name: '번역해 보기' })).toBeTruthy();
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
});

test('demo fill picks the demo sentence and fills the question', () => {
  render(<ClarifyRequest {...props()} demo={{ phrase: '그래서 못 했어?', question: '시연 질문' }} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '예시 채우기' }));
  expect(pressed('그래서 못 했어?')).toBe('true');
  expect((screen.getByLabelText('질문') as HTMLTextAreaElement).value).toBe('시연 질문');
});
