// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { BlockedNotice } from '@/components/BlockedNotice';

afterEach(cleanup);

test('BlockedNotice lists 1366, 109, 112 and hides form when no rewrites left', () => {
  const { rerender } = render(<BlockedNotice rewritesLeft={2} onRewrite={async () => {}} />);
  const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
  expect(hrefs).toEqual(['tel:1366', 'tel:109', 'tel:112']);
  expect(screen.getByRole('textbox')).toBeTruthy();
  rerender(<BlockedNotice rewritesLeft={0} onRewrite={async () => {}} />);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getAllByRole('link')).toHaveLength(3);
});

test('BlockedNotice labels the rewrite form by kind', () => {
  const { rerender } = render(<BlockedNotice rewritesLeft={1} onRewrite={async () => {}} />);
  expect(screen.getByLabelText('입장을 다시 적어 주세요')).toBeTruthy();
  rerender(<BlockedNotice kind="supplement" rewritesLeft={1} onRewrite={async () => {}} />);
  expect(screen.getByLabelText('설명을 다시 적어 주세요')).toBeTruthy();
});

test('BlockedNotice question kind has its own title and no form without onRewrite', () => {
  render(<BlockedNotice kind="question" rewritesLeft={2} />);
  expect(screen.getByText('이 질문은 전달하지 않았어요')).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.getAllByRole('link')).toHaveLength(3);
});
