// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ClarifyRequest } from '@/components/ClarifyRequest';

afterEach(cleanup);

const TEXT = '요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.';

function fill(onSubmit = vi.fn()) {
  render(<ClarifyRequest receivedText={TEXT} onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '혼자만' }));
  fireEvent.click(screen.getByRole('button', { name: '신경' }));
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '언제 그랬어?' } });
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  return onSubmit;
}

test('ClarifyRequest shows the notice before submitting', () => {
  const onSubmit = fill();
  expect(screen.getByText('보낸 사람에게 이 구절과 질문이 표시돼요')).toBeTruthy();
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(onSubmit).not.toHaveBeenCalled();
});

test('ClarifyRequest phrase is a substring of received text', () => {
  const onSubmit = fill();
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  expect(onSubmit).toHaveBeenCalledWith('혼자만 신경', '언제 그랬어?');
  expect(TEXT.includes(onSubmit.mock.calls[0][0])).toBe(true);
});

test('tapping inside the range resets to one word', () => {
  const onSubmit = vi.fn();
  render(<ClarifyRequest receivedText={TEXT} onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '나' }));
  fireEvent.click(screen.getByRole('button', { name: '쓰는' }));
  fireEvent.click(screen.getByRole('button', { name: '신경' }));
  expect(screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)).toEqual(['신경']);
});

test('extending a range backwards selects the earlier words', () => {
  const onSubmit = vi.fn();
  render(<ClarifyRequest receivedText={TEXT} onSubmit={onSubmit} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '신경' }));
  fireEvent.click(screen.getByRole('button', { name: '나' }));
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '왜?' } });
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  expect(onSubmit).toHaveBeenCalledWith('나 혼자만 신경', '왜?');
});

test('a phrase over 100 characters disables submit', () => {
  const long = Array.from({ length: 30 }, () => '가나다라').join(' ');
  render(<ClarifyRequest receivedText={long} onSubmit={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  const words = screen.getAllByRole('button', { pressed: false });
  fireEvent.click(words[0]);
  fireEvent.click(words[words.length - 1]);
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '왜?' } });
  expect(screen.getByRole('alert')).toBeTruthy();
  expect((screen.getByRole('button', { name: '더 얘기해 봐요' }) as HTMLButtonElement).disabled).toBe(true);
});
