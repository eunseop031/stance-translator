import { describe, expect, test, vi } from 'vitest';
import { HarmBlockThreshold, HarmCategory, ThinkingLevel } from '@google/genai';
import { createGeminiAi, geminiGenerateFn, isProviderBlocked, SAFETY_SETTINGS, THINKING_CONFIG } from '@/lib/ai/gemini';
import { AiUnavailableError, type TranslateInput } from '@/lib/ai/types';

const generateContent = vi.hoisted(() => vi.fn());
vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = { generateContent };
    },
  };
});

const input: TranslateInput = {
  original: '너는 맨날 설거지를 미루잖아.',
  recipientProfile: { hurtBy: 'a', hearWell: 'b' },
  relationship: { kind: 'friend', customLabel: null },
  hierarchy: null,
  previousTranslation: null,
  questionAbout: null,
  clarification: null,
};

const okJson = JSON.stringify({
  safety: 'ok',
  blocked_category: null,
  translation: '설거지가 쌓여 있으면 서운했어.',
  changes: [
    { original: '맨날', replacement_or_null: null, reason: '과장', profile_basis_or_null: null },
    { original: '미루잖아', replacement_or_null: '쌓여 있으면', reason: '상황', profile_basis_or_null: 'b' },
  ],
});

const gen = (...texts: (string | null)[]) => {
  const fn = vi.fn();
  texts.forEach((t) => fn.mockResolvedValueOnce({ text: t, blockedBySafety: false }));
  return fn;
};

describe('translate', () => {
  test('profileBasis is always null when recipient has no profile', async () => {
    const json = JSON.stringify({
      safety: 'ok',
      blocked_category: null,
      translation: '서운했어.',
      changes: [{ original: '맨날', replacement_or_null: null, reason: '과장', profile_basis_or_null: '아무 근거' }],
    });
    const ai = createGeminiAi({ model: 'm', generate: gen(json) });
    const r = await ai.translate({ ...input, recipientProfile: null });
    expect(r.safety).toBe('ok');
    expect(r.safety === 'ok' && r.translation.changes.every((c) => c.profileBasis === null)).toBe(true);
  });
  test('parses ok response into camelCase changes', async () => {
    const generate = gen(okJson);
    const ai = createGeminiAi({ model: 'm', generate });
    const r = await ai.translate(input);
    expect(r).toEqual({
      safety: 'ok',
      translation: {
        text: '설거지가 쌓여 있으면 서운했어.',
        changes: [
          { original: '맨날', replacement: null, reason: '과장', profileBasis: null },
          { original: '미루잖아', replacement: '쌓여 있으면', reason: '상황', profileBasis: 'b' },
        ],
      },
    });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0].model).toBe('m');
  });
  test('maps model blocked response to category', async () => {
    const ai = createGeminiAi({
      model: 'm',
      generate: gen(JSON.stringify({ safety: 'blocked', blocked_category: 'threat', translation: '', changes: [] })),
    });
    await expect(ai.translate(input)).resolves.toEqual({ safety: 'blocked', category: 'threat' });
  });
  test('blocked with null category falls back to other', async () => {
    const ai = createGeminiAi({
      model: 'm',
      generate: gen(JSON.stringify({ safety: 'blocked', blocked_category: null, translation: '', changes: [] })),
    });
    await expect(ai.translate(input)).resolves.toEqual({ safety: 'blocked', category: 'other' });
  });
  test('treats provider safety block as blocked', async () => {
    const ai = createGeminiAi({ model: 'm', generate: async () => ({ text: null, blockedBySafety: true }) });
    await expect(ai.translate(input)).resolves.toEqual({ safety: 'blocked', category: 'other' });
  });
  test('empty translation is retried then unavailable', async () => {
    const empty = JSON.stringify({ safety: 'ok', blocked_category: null, translation: '  ', changes: [] });
    const generate = gen(empty, empty);
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.translate(input)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(generate).toHaveBeenCalledTimes(2);
  });
  test('invalid JSON then valid retries once and succeeds', async () => {
    const generate = gen('not json', okJson);
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.translate(input)).resolves.toMatchObject({ safety: 'ok' });
    expect(generate).toHaveBeenCalledTimes(2);
  });
  test('schema mismatch twice is unavailable', async () => {
    const generate = gen('{"safety":"maybe"}', '{"safety":"maybe"}');
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.translate(input)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(generate).toHaveBeenCalledTimes(2);
  });
  test('null text is retried', async () => {
    const generate = gen(null, null);
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.translate(input)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(generate).toHaveBeenCalledTimes(2);
  });
  test('thrown error is unavailable without retry', async () => {
    const generate = vi.fn().mockRejectedValue(new Error('429'));
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.translate(input)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

describe('timeout', () => {
  test('timed-out call is unavailable', async () => {
    const generate = vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.translate(input)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(generate).toHaveBeenCalledTimes(1);
  });
  test('request passes an abort signal', async () => {
    generateContent.mockResolvedValue({ text: '{}' });
    await geminiGenerateFn('k')({ model: 'm', systemInstruction: 's', prompt: 'p', schema: {} });
    const config = generateContent.mock.calls[0][0].config;
    expect(config.abortSignal).toBeInstanceOf(AbortSignal);
  });
});

describe('sharedWant', () => {
  const swInput = {
    translationFromA: 'a',
    translationFromB: 'b',
    relationship: { kind: 'couple' as const, customLabel: null },
  };
  test('returns trimmed shared_want', async () => {
    const ai = createGeminiAi({ model: 'm', generate: gen(JSON.stringify({ shared_want: ' 서로 존중받고 싶어요. ' })) });
    await expect(ai.sharedWant(swInput)).resolves.toBe('서로 존중받고 싶어요.');
  });
  test('over 120 chars is unavailable', async () => {
    const long = JSON.stringify({ shared_want: '가'.repeat(121) });
    const generate = gen(long, long);
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.sharedWant(swInput)).rejects.toBeInstanceOf(AiUnavailableError);
  });
  test('safety block is unavailable', async () => {
    const ai = createGeminiAi({ model: 'm', generate: async () => ({ text: null, blockedBySafety: true }) });
    await expect(ai.sharedWant(swInput)).rejects.toBeInstanceOf(AiUnavailableError);
  });
  test('thrown error is unavailable without retry', async () => {
    const generate = vi.fn().mockRejectedValue(new Error('net'));
    const ai = createGeminiAi({ model: 'm', generate });
    await expect(ai.sharedWant(swInput)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

describe('unexpected errors', () => {
  test('non-parse error during parsing is wrapped as AiUnavailableError', async () => {
    const generate = vi.fn().mockResolvedValue({
      get text(): string {
        throw new TypeError('unexpected');
      },
      blockedBySafety: false,
    });
    const ai = createGeminiAi({ model: 'm', generate });
    const err = await ai.translate(input).catch((e) => e);
    expect(err).toBeInstanceOf(AiUnavailableError);
    expect((err as Error).cause).toBeInstanceOf(TypeError);
  });
});

describe('isProviderBlocked', () => {
  test('detects blockReason and blocking finish reasons', () => {
    expect(isProviderBlocked({ promptFeedback: { blockReason: 'SAFETY' } })).toBe(true);
    for (const f of ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'])
      expect(isProviderBlocked({ candidates: [{ finishReason: f }] })).toBe(true);
  });
  test('passes normal responses', () => {
    expect(isProviderBlocked({})).toBe(false);
    expect(isProviderBlocked({ candidates: [{ finishReason: 'STOP' }] })).toBe(false);
    expect(isProviderBlocked({ candidates: [{ finishReason: 'MAX_TOKENS' }] })).toBe(false);
  });
});

describe('SAFETY_SETTINGS', () => {
  test('harassment and hate speech are not provider-blocked; dangerous and sexual only at high', () => {
    const t = (c: HarmCategory) => SAFETY_SETTINGS.find((x) => x.category === c)?.threshold;
    expect(t(HarmCategory.HARM_CATEGORY_HARASSMENT)).toBe(HarmBlockThreshold.BLOCK_NONE);
    expect(t(HarmCategory.HARM_CATEGORY_HATE_SPEECH)).toBe(HarmBlockThreshold.BLOCK_NONE);
    expect(t(HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT)).toBe(HarmBlockThreshold.BLOCK_ONLY_HIGH);
    expect(t(HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT)).toBe(HarmBlockThreshold.BLOCK_ONLY_HIGH);
  });
});

describe('profileBasis 정리', () => {
  const withBasis = (basis: string | null) =>
    JSON.stringify({
      safety: 'ok',
      blocked_category: null,
      translation: '번역',
      changes: [{ original: '맨날', replacement_or_null: null, reason: 'r', profile_basis_or_null: basis }],
    });
  const profiled: TranslateInput = {
    ...input,
    recipientProfile: { hurtBy: '성격을 지적받으면 마음이 닫혀요', hearWell: '상황을 차분하게 설명해 주면 잘 들려요' },
  };
  const basisOf = async (basis: string | null) => {
    const r = await createGeminiAi({ model: 'm', generate: gen(withBasis(basis)) }).translate(profiled);
    if (r.safety !== 'ok') throw new Error('expected ok');
    return r.translation.changes[0].profileBasis;
  };

  test('프롬프트 안내 문구가 붙어 오면 프로필 문장만 남긴다', async () => {
    expect(await basisOf('나는 이런 말에 상처받아요: 성격을 지적받으면 마음이 닫혀요')).toBe('성격을 지적받으면 마음이 닫혀요');
    expect(await basisOf('- 나는 이렇게 말하면 잘 들려요: 상황을 차분하게 설명해 주면 잘 들려요')).toBe(
      '상황을 차분하게 설명해 주면 잘 들려요',
    );
  });
  test('프로필 문장과 다르면 안내 문구만 떼고 그대로 둔다', async () => {
    expect(await basisOf('나는 이런 말에 상처받아요: 성격 지적')).toBe('성격 지적');
    expect(await basisOf('차분한 설명')).toBe('차분한 설명');
  });
  test('null과 빈 근거는 null', async () => {
    expect(await basisOf(null)).toBeNull();
    expect(await basisOf('나는 이런 말에 상처받아요: ')).toBeNull();
  });
});

describe('THINKING_CONFIG', () => {
  test('응답 지연을 줄이려고 생각 단계를 LOW로 둔다', () => {
    expect(THINKING_CONFIG).toEqual({ thinkingLevel: ThinkingLevel.LOW });
  });
});
