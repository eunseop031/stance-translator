import { z } from 'zod';
import type { Hierarchy, Relationship } from './types';

/** 앞뒤 공백을 지운 뒤 길이를 검사한다. */
const text = (max: number) => z.string().trim().min(1).max(max);

export type Action =
  | { type: 'submitProfile'; hurtBy: string; hearWell: string }
  | { type: 'submitStance'; text: string }
  | { type: 'retranslate'; keepPhrase?: string }
  | { type: 'approve' }
  | { type: 'requestClarification'; phrase: string; question: string }
  | { type: 'submitSupplement'; text: string }
  | { type: 'declineClarification' }
  | { type: 'consentReveal' };

export const actionSchema: z.ZodType<Action> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('submitProfile'), hurtBy: text(200), hearWell: text(200) }),
  z.object({ type: z.literal('submitStance'), text: text(1000) }),
  // 원문에 있는지는 방을 봐야 알 수 있어 서비스에서 검사한다
  z.object({ type: z.literal('retranslate'), keepPhrase: text(100).optional() }),
  z.object({ type: z.literal('approve') }),
  z.object({ type: z.literal('requestClarification'), phrase: text(100), question: text(200) }),
  z.object({ type: z.literal('submitSupplement'), text: text(1000) }),
  z.object({ type: z.literal('declineClarification') }),
  z.object({ type: z.literal('consentReveal') }),
]);

export const createRoomSchema: z.ZodType<{ relationship: Relationship; hierarchy: Hierarchy | null }> = z.object({
  relationship: z.object({
    kind: z.enum(['couple', 'family', 'friend', 'coworker', 'custom']),
    customLabel: z.string().trim().max(30).nullable(),
  }),
  hierarchy: z.enum(['A_senior', 'B_senior', 'equal']).nullable(),
});
