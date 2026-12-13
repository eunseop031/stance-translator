import { z } from 'zod';
import type { Hierarchy, Relationship } from './types';

/** 앞뒤 공백을 지운 뒤 길이를 검사한다. */
const text = (max: number) => z.string().trim().min(1).max(max);

export type Action =
  | { type: 'submitProfile'; hurtBy: string; hearWell: string }
  | { type: 'skipProfile' }
  | { type: 'submitStance'; text: string }
  | { type: 'retranslate' }
  | { type: 'approve' }
  | { type: 'draftClarification'; phrase: string; question: string }
  | { type: 'sendClarification' }
  | { type: 'discardClarification' }
  | { type: 'submitSupplement'; text: string }
  | { type: 'declineClarification' };

export const actionSchema: z.ZodType<Action> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('submitProfile'), hurtBy: text(200), hearWell: text(200) }),
  z.object({ type: z.literal('skipProfile') }),
  z.object({ type: z.literal('submitStance'), text: text(1000) }),
  z.object({ type: z.literal('retranslate') }),
  z.object({ type: z.literal('approve') }),
  z.object({ type: z.literal('draftClarification'), phrase: text(1000), question: text(200) }),
  z.object({ type: z.literal('sendClarification') }),
  z.object({ type: z.literal('discardClarification') }),
  z.object({ type: z.literal('submitSupplement'), text: text(1000) }),
  z.object({ type: z.literal('declineClarification') }),
]);

export const createRoomSchema: z.ZodType<{ relationship: Relationship; hierarchy: Hierarchy | null }> = z.object({
  relationship: z.object({
    kind: z.enum(['couple', 'family', 'friend', 'coworker', 'custom']),
    customLabel: z.string().trim().max(30).nullable(),
  }),
  hierarchy: z.enum(['A_senior', 'B_senior', 'equal']).nullable(),
});
