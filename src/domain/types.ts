export type Side = 'A' | 'B';
export type RelationshipKind = 'couple' | 'family' | 'friend' | 'coworker' | 'custom';
export interface Relationship { kind: RelationshipKind; customLabel: string | null }
export type Hierarchy = 'A_senior' | 'B_senior' | 'equal';
export interface Profile { hurtBy: string; hearWell: string }
export interface Change { original: string; replacement: string | null; reason: string; profileBasis: string | null }
export interface Translation { text: string; changes: Change[] }
export interface Draft { original: string; translation: Translation; keepPhrases: string[]; approved: boolean }
export type ClarificationStatus = 'awaiting_sender' | 'reviewing' | 'delivered' | 'declined';
export interface Clarification { phrase: string; question: string; status: ClarificationStatus; supplement: Draft | null }
export interface Participant {
  token: string;
  profile: Profile | null;
  stance: Draft | null;              // 번역이 성공해야 생긴다. 거부된 글은 저장하지 않는다
  blockedCount: number;              // 입장+보충 누적
  blocked: boolean;                  // 직전 제출이 거부되어 안내 화면을 봐야 함
  clarification: Clarification | null; // 이 사람이 '받은' 번역에 대해 남긴 요청
  revealConsent: boolean;
}
export type Phase = 'created' | 'profiling' | 'writing' | 'delivered' | 'revealed' | 'closed';
export interface Room {
  id: string; createdAt: string; // ISO
  relationship: Relationship; hierarchy: Hierarchy | null;
  phase: Phase;
  participants: { A: Participant; B: Participant | null };
  sharedWant: string | null;
}
export type BlockedCategory = 'threat' | 'violence' | 'self_harm' | 'coercion' | 'other';
export type TranslateResult =
  | { safety: 'ok'; translation: Translation }
  | { safety: 'blocked'; category: BlockedCategory };
