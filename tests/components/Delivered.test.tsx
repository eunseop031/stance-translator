// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Delivered } from '@/components/Delivered';
import type { RoomView } from '@/domain/view';

afterEach(cleanup);

const base: RoomView = {
  roomId: 'r1', me: 'B', stage: 'delivered', partnerStage: 'done',
  relationship: { kind: 'friend', customLabel: null }, hierarchy: null,
  rewritesLeft: 3, myDraft: null,
  received: { text: '서운했어.' },
  sharedWant: '둘 다 편하게 지내고 싶어해요.',
  myRequest: null, incoming: null,
  reveal: { myConsent: false, partnerConsent: false, canConsent: true },
  revealed: null,
};
const view = (o: Partial<RoomView>): RoomView => ({ ...base, ...o });
const act = () => Promise.resolve();

test('Delivered hides shared want line when null', () => {
  render(<Delivered view={view({ sharedWant: null })} act={act} />);
  expect(screen.queryByText('둘 다 원하는 것')).toBeNull();
  cleanup();
  render(<Delivered view={base} act={act} />);
  expect(screen.getByText('둘 다 원하는 것')).toBeTruthy();
});

test('Delivered shows declined message and hides the talk-more entry', () => {
  const myRequest = { phrase: '서운했어', question: '왜?', status: 'declined' as const, supplementText: null };
  render(<Delivered view={view({ myRequest })} act={act} />);
  expect(screen.getByText('상대가 원래 표현을 유지했어요')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '더 얘기해 봐요' })).toBeNull();
});

test('Delivered shows waiting and supplement text', () => {
  const r = { phrase: 'p', question: 'q', supplementText: null };
  render(<Delivered view={view({ myRequest: { ...r, status: 'reviewing' } })} act={act} />);
  expect(screen.getByText('상대가 설명을 쓰고 있어요')).toBeTruthy();
  cleanup();
  render(<Delivered view={view({ myRequest: { ...r, status: 'delivered', supplementText: '보충이에요' } })} act={act} />);
  expect(screen.getByText('보충이에요')).toBeTruthy();
});

test('reveal button disabled while clarification in progress', () => {
  const reveal = { myConsent: false, partnerConsent: false, canConsent: false };
  render(<Delivered view={view({ reveal })} act={act} />);
  expect((screen.getByRole('button', { name: '원문 보기' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('설명이 오가는 중에는 원문을 열 수 없어요')).toBeTruthy();
});

test('reveal consent calls act; waiting text after my consent', () => {
  const a = vi.fn().mockResolvedValue(undefined);
  render(<Delivered view={base} act={a} />);
  fireEvent.click(screen.getByRole('button', { name: '원문 보기' }));
  expect(a).toHaveBeenCalledWith({ type: 'consentReveal' });
  cleanup();
  render(<Delivered view={view({ reveal: { myConsent: true, partnerConsent: false, canConsent: false } })} act={act} />);
  expect(screen.getByText('상대의 동의를 기다리고 있어요')).toBeTruthy();
});

test('incoming blocked is checked before reviewing; revealed shows originals', () => {
  const incoming = { phrase: 'p', question: 'q', status: 'reviewing' as const, myBlocked: true, draft: null };
  render(<Delivered view={view({ incoming })} act={act} />);
  expect(screen.getByText('이 글은 전달하지 않았어요')).toBeTruthy();
  cleanup();
  render(
    <Delivered
      view={view({ stage: 'revealed', revealed: { partnerOriginal: '원문이에요', partnerSupplementOriginal: null } })}
      act={act}
    />,
  );
  expect(screen.getByText('원문이에요')).toBeTruthy();
  expect(screen.getByText('서운했어.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '더 얘기해 봐요' })).toBeNull();
});
