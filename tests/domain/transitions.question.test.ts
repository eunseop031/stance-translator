import { expect, test } from 'vitest';
import {
  declineClarification,
  discardClarification,
  recordQuestionResult,
  recordSupplementResult,
  sendClarification,
} from '@/domain/transitions';
import type { TranslateResult } from '@/domain/types';
import { deliveredRoom } from './fixtures';

const OKQ: TranslateResult = { safety: 'ok', translation: { text: '번역된 질문', changes: [] } };
const OK: TranslateResult = { safety: 'ok', translation: { text: '번역:보충', changes: [] } };
const BLOCKED: TranslateResult = { safety: 'blocked', category: 'threat' };
const invalidState = expect.objectContaining({ code: 'invalid_state' });

test('draft stores both questions as drafting', () => {
  const r = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', '이게 뭔 소리야', OKQ);
  expect(r.participants.B!.clarification).toEqual({
    phrase: '번역:A의 글', question: '이게 뭔 소리야', translatedQuestion: '번역된 질문', status: 'drafting', supplement: null,
  });
});
test('phrase must be in the partner translation', () => {
  expect(() => recordQuestionResult(deliveredRoom(), 'B', '없는 문장', 'q', OKQ)).toThrow(expect.objectContaining({ code: 'invalid_input' }));
  expect(() => recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', ' ', OKQ)).toThrow(expect.objectContaining({ code: 'invalid_input' }));
});
test('phrase from the asker own stance translation is rejected', () => {
  // 번역:B의 글은 B 자신의 번역이지 A의 번역이 아니다
  expect(() => recordQuestionResult(deliveredRoom(), 'B', '번역:B의 글', 'q', OKQ)).toThrow(
    expect.objectContaining({ code: 'invalid_input' }),
  );
});
test('send and discard require drafting; draft twice is rejected', () => {
  const d = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', 'q', OKQ);
  expect(() => recordQuestionResult(d, 'B', '번역:A의 글', 'q', OKQ)).toThrow(invalidState);
  const sent = sendClarification(d, 'B');
  expect(sent.participants.B!.clarification!.status).toBe('awaiting_sender');
  expect(() => sendClarification(sent, 'B')).toThrow(invalidState);
  expect(() => discardClarification(sent, 'B')).toThrow(invalidState);
  expect(discardClarification(d, 'B').participants.B!.clarification).toBeNull();
  expect(() => sendClarification(deliveredRoom(), 'B')).toThrow(invalidState);
});
test('partner cannot answer or decline a drafting question', () => {
  const d = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', 'q', OKQ);
  expect(() => declineClarification(d, 'A')).toThrow(invalidState);
  expect(() => recordSupplementResult(d, 'A', '보충', OK)).toThrow(invalidState);
});
test('blocked question counts, flags questionBlocked, third closes', () => {
  let r = deliveredRoom();
  r.participants.B!.blockedCount = 2;
  r = recordQuestionResult(r, 'B', '번역:A의 글', '위협', BLOCKED);
  expect(r.phase).toBe('closed');
  const once = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', '위협', BLOCKED);
  expect(once.participants.B).toMatchObject({ questionBlocked: true, blockedCount: 1, clarification: null, blocked: false });
  const ok = recordQuestionResult(once, 'B', '번역:A의 글', 'q', OKQ);
  expect(ok.participants.B!.questionBlocked).toBe(false);
});
