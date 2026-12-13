import type { Profile, Relationship, TranslateResult } from '@/domain/types';

export interface TranslateInput {
  original: string;
  recipientProfile: Profile | null;
  relationship: Relationship;
  hierarchy: 'sender_senior' | 'recipient_senior' | 'equal' | null;
  previousTranslation: string | null; // 다시 번역할 때
  questionAbout: string | null; // 질문을 번역할 때, 질문이 가리키는 문장(받는 사람이 쓴 번역문 속)
  clarification: { phrase: string; question: string } | null; // 보충 설명일 때
}

export interface SharedWantInput {
  translationFromA: string;
  translationFromB: string;
  relationship: Relationship;
}

export interface AiClient {
  translate(input: TranslateInput): Promise<TranslateResult>;
  sharedWant(input: SharedWantInput): Promise<string>;
}

export class AiUnavailableError extends Error {
  constructor(message = 'AI를 사용할 수 없어요', options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AiUnavailableError';
  }
}
