export type Side = 'A' | 'B';
export type RelationshipKind = 'couple' | 'family' | 'friend' | 'coworker' | 'custom';
export interface Relationship { kind: RelationshipKind; customLabel: string | null }
export type Hierarchy = 'A_senior' | 'B_senior' | 'equal';
export interface Profile { hurtBy: string; hearWell: string }
export interface Change { original: string; replacement: string | null; reason: string; profileBasis: string | null }
export interface Translation { text: string; changes: Change[] }
export interface Draft { original: string; translation: Translation; approved: boolean }
export type ClarificationStatus = 'drafting' | 'awaiting_sender' | 'reviewing' | 'delivered' | 'declined';
export interface Clarification {
  phrase: string;
  question: string;           // 질문한 사람의 원문. 누구에게도 보이지 않는다
  translatedQuestion: string; // 원래 글쓴이를 위해 번역한 질문. 보낸 뒤에만 상대에게 보인다
  status: ClarificationStatus;
  supplement: Draft | null;
}
/** null = 아직 안 정함, 'skipped' = 건너뜀 */
export type ProfileState = Profile | 'skipped' | null;
export interface Participant {
  token: string;
  profile: ProfileState;
  stance: Draft | null;              // 번역이 성공해야 생긴다. 거부된 글은 저장하지 않는다
  blockedCount: number;              // 입장·보충 설명·질문 누적
  blocked: boolean;                  // 직전 제출이 거부되어 안내 화면을 봐야 함
  clarification: Clarification | null; // 이 사람이 '받은' 번역에 대해 남긴 요청
  pendingOriginal: string | null;    // 상대 프로필이 정해지길 기다리는 원문(서버가 나중에 번역)
  pendingFailed: boolean;            // 기다리던 번역이 실패해 다시 시도가 필요함
  pendingSince: string | null;       // 원문을 맡긴 시각(ISO). 번역이 멈춘 채 오래 걸렸는지 가늠한다
  questionBlocked: boolean;          // 직전 질문 번역이 거부되어 안내를 봐야 함
}
export type Phase = 'created' | 'writing' | 'delivered' | 'closed';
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
