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
