import { describe, expect, test, vi } from 'vitest';
import { DEMO_RESPONSES, DEMO_SCRIPT } from '@/lib/ai/demo-script';
import { normalizeKey, withDemoFallback } from '@/lib/ai/fallback';
import {
  AiUnavailableError,
  type AiClient,
  type TranslateInput,
} from '@/lib/ai/types';
import type { TranslateResult } from '@/domain/types';
import { splitSentences } from '@/lib/sentences';

function inputFor(original: string): TranslateInput {
  return {
    original,
    recipientProfile: DEMO_SCRIPT.B.profile,
    relationship: DEMO_SCRIPT.relationship,
    hierarchy: null,
    previousTranslation: null,
    questionAbout: null,
    clarification: null,
  };
}

function failingClient(): AiClient {
  return {
    translate: vi.fn().mockRejectedValue(new AiUnavailableError()),
    sharedWant: vi.fn().mockRejectedValue(new AiUnavailableError()),
  };
}

const keyA = normalizeKey(DEMO_SCRIPT.A.stance);
const keyB = normalizeKey(DEMO_SCRIPT.B.stance);
const keyS = normalizeKey(DEMO_SCRIPT.A.supplement);
const keyQ = normalizeKey(DEMO_SCRIPT.B.clarification.question);

describe('normalizeKey', () => {
  test('trims and collapses whitespace', () => {
    expect(normalizeKey('  가  나\n다 ')).toBe('가 나 다');
  });
});

describe('withDemoFallback', () => {
  test('passes through primary result untouched', async () => {
    const result: TranslateResult = {
      safety: 'ok',
      translation: { text: '실제 번역', changes: [] },
    };
    const primary: AiClient = {
      translate: vi.fn().mockResolvedValue(result),
      sharedWant: vi.fn().mockResolvedValue('실제 공통점'),
    };
    const client = withDemoFallback(primary);
    expect(await client.translate(inputFor(DEMO_SCRIPT.A.stance))).toBe(result);
    expect(
      await client.sharedWant({
        translationFromA: 'a',
        translationFromB: 'b',
        relationship: DEMO_SCRIPT.relationship,
      }),
    ).toBe('실제 공통점');
  });

  test('on unavailable, returns stored translation for demo text with extra spaces', async () => {
    const client = withDemoFallback(failingClient());
    const result = await client.translate(
      inputFor('너는  맨날 설거지를 미루잖아.  진짜 이기적이야. '),
    );
    expect(result).toEqual({ safety: 'ok', translation: DEMO_RESPONSES.translations[keyA] });
  });

  test('on unavailable, a skipped recipient gets no profileBasis', async () => {
    const client = withDemoFallback(failingClient());
    const result = await client.translate({ ...inputFor(DEMO_SCRIPT.A.stance), recipientProfile: null });
    if (result.safety !== 'ok') throw new Error('expected ok');
    expect(result.translation.changes.length).toBeGreaterThan(0);
    expect(result.translation.changes.every((c) => c.profileBasis === null)).toBe(true);
    // 프로필이 있으면 저장된 근거를 그대로 쓴다
    const withProfile = await client.translate(inputFor(DEMO_SCRIPT.A.stance));
    if (withProfile.safety !== 'ok') throw new Error('expected ok');
    expect(withProfile.translation.changes.some((c) => c.profileBasis !== null)).toBe(true);
  });

  test('on unavailable, retranslation and supplement also use the stored response', async () => {
    const client = withDemoFallback(failingClient());
    const retry = await client.translate({
      ...inputFor(DEMO_SCRIPT.B.stance),
      previousTranslation: '이전 번역',
    });
    expect(retry).toEqual({ safety: 'ok', translation: DEMO_RESPONSES.translations[keyB] });
    const supplement = await client.translate({
      ...inputFor(DEMO_SCRIPT.A.supplement),
      clarification: DEMO_SCRIPT.B.clarification,
    });
    expect(supplement).toEqual({ safety: 'ok', translation: DEMO_RESPONSES.translations[keyS] });
  });

  test('mutating a returned translation does not affect the next lookup', async () => {
    const client = withDemoFallback(failingClient());
    const first = await client.translate(inputFor(DEMO_SCRIPT.A.stance));
    if (first.safety !== 'ok') throw new Error('expected ok');
    first.translation.text = '변조';
    first.translation.changes.pop();
    const second = await client.translate(inputFor(DEMO_SCRIPT.A.stance));
    expect(second).toEqual({ safety: 'ok', translation: DEMO_RESPONSES.translations[keyA] });
    expect(DEMO_RESPONSES.translations[keyA].changes).toHaveLength(3);
  });

  test('on unavailable, non-demo text rethrows', async () => {
    const client = withDemoFallback(failingClient());
    await expect(client.translate(inputFor('다른 글'))).rejects.toBeInstanceOf(AiUnavailableError);
  });

  test('on unavailable, sharedWant returns stored sentence only for the stored translations', async () => {
    const client = withDemoFallback(failingClient());
    const { translationFromA, translationFromB, text } = DEMO_RESPONSES.sharedWant;
    const relationship = DEMO_SCRIPT.relationship;
    expect(await client.sharedWant({ translationFromA, translationFromB, relationship })).toBe(text);
    await expect(
      client.sharedWant({ translationFromA, translationFromB: '다른 번역', relationship }),
    ).rejects.toBeInstanceOf(AiUnavailableError);
  });

  test('non-AiUnavailableError errors are not swallowed', async () => {
    const primary: AiClient = {
      translate: vi.fn().mockRejectedValue(new Error('boom')),
      sharedWant: vi.fn(),
    };
    await expect(
      withDemoFallback(primary).translate(inputFor(DEMO_SCRIPT.A.stance)),
    ).rejects.toThrow('boom');
  });

  test('primary blocked result is never replaced', async () => {
    const blocked: TranslateResult = { safety: 'blocked', category: 'threat' };
    const primary: AiClient = {
      translate: vi.fn().mockResolvedValue(blocked),
      sharedWant: vi.fn(),
    };
    const result = await withDemoFallback(primary).translate(inputFor(DEMO_SCRIPT.A.stance));
    expect(result).toEqual(blocked);
  });
});

describe('demo question', () => {
  test('has a stored translation', async () => {
    const client = withDemoFallback(failingClient());
    const r = await client.translate({
      ...inputFor(DEMO_SCRIPT.B.clarification.question),
      questionAbout: DEMO_SCRIPT.B.clarification.phrase,
    });
    expect(r.safety).toBe('ok');
  });
  test('phrase is a sentence of the demo translation', () => {
    expect(splitSentences(DEMO_RESPONSES.translations[keyA].text)).toContain(DEMO_SCRIPT.B.clarification.phrase);
  });
});

describe('demo script data', () => {
  test('demo A translation mentions B profile basis', () => {
    const t = DEMO_RESPONSES.translations[keyA];
    expect(t.changes.map((c) => c.original)).toEqual(['맨날', '미루잖아', '이기적이야']);
    expect(t.changes[2].profileBasis).toBe(DEMO_SCRIPT.B.profile.hurtBy);
  });

  test('A fixture matches the spec example', () => {
    const t = DEMO_RESPONSES.translations[keyA];
    expect(t.text).toBe('요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.');
    expect(t.changes.map((c) => c.replacement)).toEqual([null, '쌓여 있으면', '서운했어']);
  });

  test('clarification phrase is inside A fixture translation', () => {
    expect(DEMO_RESPONSES.translations[keyA].text).toContain(DEMO_SCRIPT.B.clarification.phrase);
  });

  test('every change.original is a substring of its source text', () => {
    const sources = [DEMO_SCRIPT.A.stance, DEMO_SCRIPT.B.stance, DEMO_SCRIPT.A.supplement, DEMO_SCRIPT.B.clarification.question];
    expect(Object.keys(DEMO_RESPONSES.translations).sort()).toEqual(
      sources.map(normalizeKey).sort(),
    );
    for (const [key, t] of Object.entries(DEMO_RESPONSES.translations)) {
      if (key !== keyQ) expect(t.changes.length).toBeGreaterThan(0);
      for (const c of t.changes) {
        expect(key).toContain(c.original);
        if (c.replacement !== null) expect(t.text).toContain(c.replacement);
      }
    }
  });

  test('profileBasis quotes the recipient profile verbatim or is null', () => {
    const recipient: Record<string, string[]> = {
      [keyA]: Object.values(DEMO_SCRIPT.B.profile),
      [keyB]: Object.values(DEMO_SCRIPT.A.profile),
      [keyS]: Object.values(DEMO_SCRIPT.B.profile),
    };
    for (const [key, t] of Object.entries(DEMO_RESPONSES.translations)) {
      for (const c of t.changes) {
        if (c.profileBasis !== null) expect(recipient[key]).toContain(c.profileBasis);
      }
    }
  });

  test('sharedWant uses the stored B/A stance translations', () => {
    const sw = DEMO_RESPONSES.sharedWant;
    expect(sw.translationFromA).toBe(DEMO_RESPONSES.translations[keyA].text);
    expect(sw.translationFromB).toBe(DEMO_RESPONSES.translations[keyB].text);
    expect(sw.text.length).toBeGreaterThanOrEqual(1);
    expect(sw.text.length).toBeLessThanOrEqual(120);
  });

  test('script values match the brief', () => {
    expect(DEMO_SCRIPT.relationship).toEqual({ kind: 'friend', customLabel: null });
    expect(DEMO_SCRIPT.A.profile).toEqual({
      hurtBy: '무시당하는 느낌이 들면 상처받아요',
      hearWell: '구체적으로 뭘 원하는지 말해주면 잘 들려요',
    });
    expect(DEMO_SCRIPT.B.profile).toEqual({
      hurtBy: '성격을 지적받으면 마음이 닫혀요',
      hearWell: '상황을 차분하게 설명해 주면 잘 들려요',
    });
    expect(DEMO_SCRIPT.A.stance).toBe('너는 맨날 설거지를 미루잖아. 진짜 이기적이야.');
    expect(DEMO_SCRIPT.B.stance).toBe('나도 바빠서 그런 건데 매번 잔소리하니까 집에 오기 싫어.');
    expect(DEMO_SCRIPT.B.clarification).toEqual({
      phrase: '요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.',
      question: '어떤 때 그렇게 느꼈는지 알려줄래?',
    });
    expect(DEMO_SCRIPT.A.supplement).toBe('어제도 내가 퇴근하고 와서 혼자 다 했잖아. 그때 좀 지쳤어.');
  });
});
