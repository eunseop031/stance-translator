import { GoogleGenAI, HarmBlockThreshold, HarmCategory, FinishReason, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import type { Profile, TranslateResult } from '@/domain/types';
import {
  SHARED_WANT_RESPONSE_SCHEMA,
  SHARED_WANT_SYSTEM,
  TRANSLATE_RESPONSE_SCHEMA,
  TRANSLATE_SYSTEM,
  buildSharedWantPrompt,
  buildTranslatePrompt,
} from './prompts';
import { AiUnavailableError, type AiClient } from './types';

export type GenerateFn = (req: {
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: object;
}) => Promise<{ text: string | null; blockedBySafety: boolean }>;

const translateSchema = z.object({
  safety: z.enum(['ok', 'blocked']),
  blocked_category: z.enum(['threat', 'violence', 'self_harm', 'coercion', 'other']).nullable(),
  translation: z.string(),
  changes: z.array(
    z.object({
      original: z.string(),
      replacement_or_null: z.string().nullable(),
      reason: z.string(),
      profile_basis_or_null: z.string().nullable(),
    }),
  ),
});

const PROFILE_LABEL = /^\s*-?\s*나는 (이런 말에 상처받아요|이렇게 말하면 잘 들려요)\s*:\s*/;

/** 모델이 프롬프트의 안내 문구까지 인용해도 프로필 문장만 남긴다. */
function cleanProfileBasis(basis: string | null, profile: Profile | null): string | null {
  if (basis === null || profile === null) return null;
  for (const p of [profile.hurtBy, profile.hearWell]) if (p && basis.includes(p)) return p;
  const stripped = basis.replace(PROFILE_LABEL, '').trim();
  return stripped === '' ? null : stripped;
}

const sharedWantSchema = z.object({ shared_want: z.string().trim().min(1).max(120) });

class Retry extends Error {}

export function createGeminiAi(opts: { generate: GenerateFn; model: string }): AiClient {
  // 호출 → 파싱. 형식 문제(Retry)는 1회 재시도, 던져진 예외(429·네트워크)는 재시도 없이 불가 처리.
  async function run<T>(
    systemInstruction: string,
    prompt: string,
    schema: object,
    parse: (text: string) => T,
    onSafetyBlock: () => T,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Awaited<ReturnType<GenerateFn>>;
      try {
        res = await opts.generate({ model: opts.model, systemInstruction, prompt, schema });
      } catch (e) {
        throw new AiUnavailableError('AI 호출에 실패했어요', { cause: e });
      }
      if (res.blockedBySafety) return onSafetyBlock();
      try {
        if (res.text === null) throw new Retry('empty');
        return parse(res.text);
      } catch (e) {
        if (!(e instanceof Retry) && !(e instanceof SyntaxError) && !(e instanceof z.ZodError))
          throw new AiUnavailableError('AI 응답을 처리하지 못했어요', { cause: e });
      }
    }
    throw new AiUnavailableError('AI 응답을 해석하지 못했어요');
  }

  return {
    translate: (input) =>
      run<TranslateResult>(
        TRANSLATE_SYSTEM,
        buildTranslatePrompt(input),
        TRANSLATE_RESPONSE_SCHEMA,
        (text) => {
          const r = translateSchema.parse(JSON.parse(text));
          if (r.safety === 'blocked') return { safety: 'blocked', category: r.blocked_category ?? 'other' };
          if (r.translation.trim() === '') throw new Retry('empty translation');
          return {
            safety: 'ok',
            translation: {
              text: r.translation,
              changes: r.changes.map((c) => ({
                original: c.original,
                replacement: c.replacement_or_null,
                reason: c.reason,
                profileBasis: cleanProfileBasis(c.profile_basis_or_null, input.recipientProfile),
              })),
            },
          };
        },
        () => ({ safety: 'blocked', category: 'other' }),
      ),
    sharedWant: (input) =>
      run<string>(
        SHARED_WANT_SYSTEM,
        buildSharedWantPrompt(input),
        SHARED_WANT_RESPONSE_SCHEMA,
        (text) => sharedWantSchema.parse(JSON.parse(text)).shared_want,
        () => {
          throw new AiUnavailableError('AI가 공통점 생성을 거부했어요');
        },
      ),
  };
}

const BLOCKING_FINISH_REASONS: string[] = [
  FinishReason.SAFETY,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.BLOCKLIST,
  FinishReason.SPII,
];

export function isProviderBlocked(res: {
  promptFeedback?: { blockReason?: unknown } | null;
  candidates?: { finishReason?: unknown }[] | null;
}): boolean {
  const reason = res.candidates?.[0]?.finishReason;
  return !!res.promptFeedback?.blockReason || (typeof reason === 'string' && BLOCKING_FINISH_REASONS.includes(reason));
}

/** 욕설·모욕은 순화 대상이라 제공자 차단을 끄고, 차단 판단은 모델의 safety 필드에 맡긴다. */
export const SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
];

/** 기본 생각 단계는 Flash에서 8~10초가 걸린다. LOW는 약 3초이고 번역 품질과 안전 판단이 같았다. */
export const THINKING_CONFIG = { thinkingLevel: ThinkingLevel.LOW };

/** 응답이 멈춘 호출이 함수 최대 시간까지 붙들리지 않도록 끊는다. 끊긴 호출은 AiUnavailableError가 된다. */
export const GEMINI_TIMEOUT_MS = 30_000;

export function geminiGenerateFn(apiKey: string): GenerateFn {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, systemInstruction, prompt, schema }) => {
    const res = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        safetySettings: SAFETY_SETTINGS,
        thinkingConfig: THINKING_CONFIG,
        abortSignal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      },
    });
    const blockedBySafety = isProviderBlocked(res);
    return { text: blockedBySafety ? null : (res.text ?? null), blockedBySafety };
  };
}
