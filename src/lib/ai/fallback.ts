import { DEMO_RESPONSES, normalizeKey } from './demo-script';
import { AiUnavailableError, type AiClient } from './types';

export { normalizeKey };

/**
 * primary가 AiUnavailableError를 던질 때만 시연용 저장 응답을 쓴다.
 * 정상 응답(blocked 포함)과 다른 오류는 절대 바꾸지 않는다.
 */
export function withDemoFallback(
  primary: AiClient,
  responses: typeof DEMO_RESPONSES = DEMO_RESPONSES,
): AiClient {
  return {
    async translate(input) {
      try {
        return await primary.translate(input);
      } catch (e) {
        if (!(e instanceof AiUnavailableError)) throw e;
        const key = normalizeKey(input.original);
        const stored = Object.hasOwn(responses.translations, key)
          ? responses.translations[key]
          : undefined;
        if (!stored) throw e;
        const translation = structuredClone(stored);
        // 프로필을 건너뛴 상대에게는 근거로 삼을 프로필이 없으므로 저장된 근거를 지운다
        if (input.recipientProfile === null) for (const c of translation.changes) c.profileBasis = null;
        return { safety: 'ok', translation };
      }
    },
    async sharedWant(input) {
      try {
        return await primary.sharedWant(input);
      } catch (e) {
        if (!(e instanceof AiUnavailableError)) throw e;
        const s = responses.sharedWant;
        if (input.translationFromA === s.translationFromA && input.translationFromB === s.translationFromB) {
          return s.text;
        }
        throw e;
      }
    },
  };
}
