// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Delivered } from '@/components/Delivered';
import { DEMO_RESPONSES, DEMO_SCRIPT, normalizeKey } from '@/lib/ai/demo-script';
import type { RoomView } from '@/domain/view';

afterEach(() => {
  cleanup();
  window.history.pushState({}, '', '/');
});

const draft = {
  original: DEMO_SCRIPT.A.supplement,
  translation: DEMO_RESPONSES.translations[normalizeKey(DEMO_SCRIPT.A.supplement)],
  keepPhrases: [],
  approved: false,
};
const base: RoomView = {
  roomId: 'r1', me: 'A', stage: 'delivered', partnerStage: 'done',
  relationship: { kind: 'friend', customLabel: null }, hierarchy: null,
  rewritesLeft: 3, myDraft: null,
  received: { text: DEMO_RESPONSES.translations[normalizeKey(DEMO_SCRIPT.B.stance)].text },
  sharedWant: null,
  myRequest: null,
  incoming: { phrase: '구절', question: '질문?', status: 'awaiting_sender', myBlocked: false, draft: null },
  reveal: { myConsent: false, partnerConsent: false, canConsent: false },
  revealed: null,
};
const view = (o: Partial<RoomView>): RoomView => ({ ...base, ...o });
const inc = (o: Partial<NonNullable<RoomView['incoming']>>) => ({ ...base.incoming!, ...o });

test('decline calls act with declineClarification', () => {
  const act = vi.fn().mockResolvedValue(undefined);
  render(<Delivered view={base} act={act} />);
  expect(screen.getByText('구절')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '원래 표현 유지' }));
  expect(act).toHaveBeenCalledWith({ type: 'declineClarification' });
});

test('writing a supplement calls act with submitSupplement', async () => {
  const act = vi.fn().mockResolvedValue(undefined);
  render(<Delivered view={base} act={act} />);
  fireEvent.click(screen.getByRole('button', { name: '직접 설명 쓰기' }));
  fireEvent.change(screen.getByLabelText('직접 설명 쓰기'), { target: { value: '설명이에요' } });
  fireEvent.click(screen.getByRole('button', { name: '번역하기' }));
  await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'submitSupplement', text: '설명이에요' }));
});

test('reviewing renders MirrorReview; approve and retranslate call act', async () => {
  const act = vi.fn().mockResolvedValue(undefined);
  render(<Delivered view={view({ incoming: inc({ status: 'reviewing', draft }) })} act={act} />);
  expect(screen.getByText('상대에게 갈 번역')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '"했잖아" 부분은 내 뜻을 살려줘' }));
  await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'retranslate', keepPhrase: '했잖아' }));
  fireEvent.click(await screen.findByRole('button', { name: '승인' }));
  await waitFor(() => expect(act).toHaveBeenCalledWith({ type: 'approve' }));
});

test('myBlocked takes precedence over reviewing', () => {
  const act = vi.fn();
  render(<Delivered view={view({ incoming: inc({ status: 'reviewing', myBlocked: true, draft }) })} act={act} />);
  expect(screen.getByText('이 글은 전달하지 않았어요')).toBeTruthy();
  expect(screen.queryByText('상대에게 갈 번역')).toBeNull();
});

test('demo: supplement text offered only for A', () => {
  window.history.pushState({}, '', '/?demo=1');
  render(<Delivered view={base} act={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '직접 설명 쓰기' }));
  fireEvent.click(screen.getByRole('button', { name: '예시 채우기' }));
  expect((screen.getByLabelText('직접 설명 쓰기') as HTMLTextAreaElement).value).toBe(DEMO_SCRIPT.A.supplement);
  cleanup();
  render(<Delivered view={view({ me: 'B' })} act={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '직접 설명 쓰기' }));
  expect(screen.queryByRole('button', { name: '예시 채우기' })).toBeNull();
});

test('demo: B example fill submits the demo phrase and question', async () => {
  window.history.pushState({}, '', '/?demo=1');
  const act = vi.fn().mockResolvedValue(undefined);
  const received = { text: DEMO_RESPONSES.translations[normalizeKey(DEMO_SCRIPT.A.stance)].text };
  render(<Delivered view={view({ me: 'B', incoming: null, received })} act={act} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '예시 채우기' }));
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  const { phrase, question } = DEMO_SCRIPT.B.clarification;
  await waitFor(() =>
    expect(act).toHaveBeenCalledWith({ type: 'requestClarification', phrase, question }),
  );
});

test('demo example fill hidden for A', () => {
  window.history.pushState({}, '', '/?demo=1');
  render(<Delivered view={view({ incoming: null })} act={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  expect(screen.queryByRole('button', { name: '예시 채우기' })).toBeNull();
});

test('blocked supplement still offers keeping the original expression', () => {
  const act = vi.fn().mockResolvedValue(undefined);
  render(<Delivered view={view({ incoming: inc({ myBlocked: true }) })} act={act} />);
  fireEvent.click(screen.getByRole('button', { name: '원래 표현 유지' }));
  expect(act).toHaveBeenCalledWith({ type: 'declineClarification' });
});
