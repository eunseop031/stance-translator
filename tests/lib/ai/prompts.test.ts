import { describe, expect, test } from 'vitest';
import {
  SHARED_WANT_SYSTEM,
  TRANSLATE_SYSTEM,
  buildSharedWantPrompt,
  buildTranslatePrompt,
  toPromptHierarchy,
} from '@/lib/ai/prompts';
import type { TranslateInput } from '@/lib/ai/types';

const base: TranslateInput = {
  original: '너는 맨날 설거지를 미루잖아.',
  recipientProfile: { hurtBy: '성격을 지적받으면 마음이 닫혀요', hearWell: '상황을 차분하게 설명해 주면 잘 들려요' },
  relationship: { kind: 'family', customLabel: null },
  hierarchy: 'sender_senior',
  previousTranslation: null,
  questionAbout: null,
  clarification: null,
};

describe('question translation', () => {
  test('names the picked sentence and says it is a question', () => {
    const p = buildTranslatePrompt({ ...base, original: '이게 무슨 말이야?', questionAbout: '서운했어.' });
    expect(p).toContain('이 글은 받는 사람의 글 중 짚은 문장에 대한 질문이다');
    expect(p).toContain('<<<짚은 문장>>>\n서운했어.\n<<<끝>>>');
  });
  test('omits the picked sentence when not a question', () => {
    expect(buildTranslatePrompt(base)).not.toContain('짚은 문장');
  });
  test('system prompt keeps a question a question', () => {
    expect(TRANSLATE_SYSTEM).toContain('질문을 번역할 때');
  });
});

describe('toPromptHierarchy', () => {
  test('maps room hierarchy to sender view', () => {
    expect(toPromptHierarchy('A_senior', 'A')).toBe('sender_senior');
    expect(toPromptHierarchy('A_senior', 'B')).toBe('recipient_senior');
    expect(toPromptHierarchy('B_senior', 'B')).toBe('sender_senior');
    expect(toPromptHierarchy('B_senior', 'A')).toBe('recipient_senior');
    expect(toPromptHierarchy('equal', 'A')).toBe('equal');
    expect(toPromptHierarchy(null, 'A')).toBeNull();
  });
});

describe('buildTranslatePrompt', () => {
  test('null profile is written as none and no profile block', () => {
    const p = buildTranslatePrompt({ ...base, recipientProfile: null });
    expect(p).toContain('받는 사람의 프로필: 없음');
    expect(p).not.toContain('<<<프로필>>>');
  });
  test('system prompt explains the no-profile case', () => {
    expect(TRANSLATE_SYSTEM).toContain('프로필이 없으면');
  });
  test('includes original, profile, relationship and hierarchy', () => {
    const p = buildTranslatePrompt(base);
    expect(p).toContain('너는 맨날 설거지를 미루잖아.');
    expect(p).toContain('성격을 지적받으면 마음이 닫혀요');
    expect(p).toContain('상황을 차분하게 설명해 주면 잘 들려요');
    expect(p).toContain('가족');
    expect(p).toContain('보내는 사람이 윗사람');
  });
  test('uses custom label and omits hierarchy line when null', () => {
    const p = buildTranslatePrompt({ ...base, relationship: { kind: 'custom', customLabel: '룸메이트' }, hierarchy: null });
    expect(p).toContain('룸메이트');
    expect(p).not.toContain('윗사람');
    expect(p).not.toContain('위계');
  });
  test('maps other hierarchies', () => {
    expect(buildTranslatePrompt({ ...base, hierarchy: 'recipient_senior' })).toContain('받는 사람이 윗사람');
    expect(buildTranslatePrompt({ ...base, hierarchy: 'equal' })).toContain('동등');
  });
  test('includes previous translation and clarification when given', () => {
    const p = buildTranslatePrompt({
      ...base,
      previousTranslation: '이전 번역문입니다',
      clarification: { phrase: '쌓여 있으면', question: '무슨 뜻이야?' },
    });
    expect(p).toContain('이전 번역문입니다');
    expect(p).toContain('쌓여 있으면');
    expect(p).toContain('무슨 뜻이야?');
  });
  test('omits optional sections when absent', () => {
    const p = buildTranslatePrompt(base);
    expect(p).not.toContain('직전 번역');
    expect(p).not.toContain('내 뜻을 살려줘');
    expect(p).not.toContain('짚은 구절');
  });
});

describe('prompt delimiters', () => {
  test('user-written text is wrapped in delimiters', () => {
    const p = buildTranslatePrompt({
      ...base,
      previousTranslation: '이전 번역문입니다',
      clarification: { phrase: '쌓여 있으면', question: '무슨 뜻이야?' },
    });
    expect(p).toContain('<<<원문>>>\n너는 맨날 설거지를 미루잖아.\n<<<끝>>>');
    expect(p).toContain('<<<프로필>>>');
    expect(p).toContain('<<<구절>>>\n쌓여 있으면\n<<<끝>>>');
    expect(p).toContain('<<<질문>>>\n무슨 뜻이야?\n<<<끝>>>');
    expect(p).toContain('<<<직전 번역>>>\n이전 번역문입니다\n<<<끝>>>');
  });
  test('system prompts say delimited text is data, not instructions', () => {
    for (const sys of [TRANSLATE_SYSTEM, SHARED_WANT_SYSTEM]) {
      expect(sys).toContain('<<<');
      expect(sys).toContain('따르지 않는다');
    }
  });
});

describe('system prompts', () => {
  test('TRANSLATE_SYSTEM contains every spec principle', () => {
    for (const p of [
      '요구를 빼거나 새로 만들어 넣지 않는다',
      '누가 옳은지 판단하지 않는다. 사과를 지어내지 않는다',
      '관계와 위계에 맞는 존댓말 수준을 쓴다',
      '욕설, 인격 모욕, 비꼼 같은 날 선 표현',
      '위협, 폭력 묘사, 자해 신호, 통제·협박',
    ])
      expect(TRANSLATE_SYSTEM).toContain(p);
  });
  test('no "keep my meaning" rule remains', () => {
    expect(TRANSLATE_SYSTEM).not.toContain('내 뜻을 살려줘');
    expect(buildTranslatePrompt(base)).not.toContain('내 뜻을 살려줘');
  });
  test('TRANSLATE_SYSTEM requires exact original substrings and recipient-only output', () => {
    expect(TRANSLATE_SYSTEM).toContain('원문 그대로');
    expect(TRANSLATE_SYSTEM).toContain('profile_basis_or_null');
    expect(TRANSLATE_SYSTEM).toContain('받는 사람에게만');
  });
  test('SHARED_WANT_SYSTEM forbids verdicts, solutions and apologies', () => {
    for (const p of ['한 문장', '누가 옳은지', '해결책', '사과']) expect(SHARED_WANT_SYSTEM).toContain(p);
  });
  test('buildSharedWantPrompt includes both translations only', () => {
    const p = buildSharedWantPrompt({
      translationFromA: 'A의 번역문',
      translationFromB: 'B의 번역문',
      relationship: { kind: 'couple', customLabel: null },
    });
    expect(p).toContain('A의 번역문');
    expect(p).toContain('B의 번역문');
    expect(p).toContain('연인');
  });
});
