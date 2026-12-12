# 입장 번역기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 두 사람이 각자 폰으로 입장을 쓰고, AI가 받는 사람 프로필에 맞춰 번역하고, 보내는 사람이 말버릇 거울에서 승인해야 전달되는 웹앱을 하루 안에 배포한다.

**Architecture:** 방 하나는 Supabase `rooms` 테이블의 JSON 한 행이다. 모든 상태 변화는 `src/domain/`의 순수 함수(AI 결과를 인자로 받음)로만 일어나고, `src/server/room-service.ts`가 "불러오기 → AI 호출 → 전이 적용 → 버전 검사 저장 → 실시간 알림"을 조율한다. 클라이언트는 서버가 참가자별로 잘라 준 `RoomView`만 받으므로 원문 숨김은 서버에서 보장되고, 실시간 채널에는 내용 없이 "바뀌었음" 신호만 흐른다.

**Tech Stack:** Next.js (App Router, TypeScript, Tailwind), `@google/genai`, `@supabase/supabase-js`, `zod`, Vitest + Testing Library(jsdom), Vercel.

**Spec:** `docs/superpowers/specs/2026-12-12-stance-translator-design.md`

## Global Constraints

- 한국어만 지원한다. 화면 문구는 모두 한국어.
- 로그인 없음. 참가자는 방 링크 + `localStorage`의 참가자 토큰(키: `stance:token:<roomId>`)으로 식별한다.
- 원문은 상대에게 가는 API 응답에 포함하지 않는다. 둘 다 원문 공개에 동의하기 전까지 상대의 `original`, `changes`, `keepPhrases`는 어떤 형태로도 응답에 없어야 한다.
- 방은 만든 지 24시간이 지나면 조회 불가(404)이고 정리된다.
- 위험 신호로 거부된 사람은 다시 쓰기 최대 2번. 사람별 누적 3번째 거부 시 방은 `closed`. 거부 횟수는 입장과 보충 설명을 합쳐 사람별로 센다.
- "더 얘기해 봐요"는 받는 사람마다 1회.
- 모델은 환경 변수 `GEMINI_MODEL`로 바꾼다(개발: Flash-Lite, 시연: Flash). 시작 전에 AI Studio에서 실제 모델 이름과 무료 한도를 확인해 `.env.example`에 적는다.
- 판결하지 않는다, 해결책을 제안하지 않는다, 사과를 지어내지 않는다 — 프롬프트와 화면 문구 모두.
- 고정 문구 (정확히 이대로, `src/lib/copy.ts`에 모은다):
  - 부제: `판결 대신 번역`
  - 첫 화면 안내: `시연용 서비스이며 입력 내용이 AI 제공사로 전송됩니다`
  - 프로필 문항: `나는 이런 말에 상처받아요` / `나는 이렇게 말하면 잘 들려요`
  - 상대가 거부·다시 쓰기 중일 때 보이는 문구: `상대가 입장을 정리하고 있어요`
  - 방 닫힘: `이 대화는 여기서 멈춰요` (이유 문구 없음)
  - 버튼: `더 얘기해 봐요`, `원문 보기`, `승인`, `다시 번역`, `"{구절}" 부분은 내 뜻을 살려줘`
  - 더 얘기해 봐요 사전 안내: `보낸 사람에게 이 구절과 질문이 표시돼요`
  - 보충 거절 시 받는 사람에게: `상대가 원래 표현을 유지했어요`
  - 공통점 제목: `둘 다 원하는 것`
  - 거부 안내의 상담 기관: `여성긴급전화 1366`, `자살예방상담 109`, `경찰 112`
  - 말버릇 거울 근거 표기: `(상대 프로필: "{profileBasis}")`

## Review Focus

1. **두 사람이 거의 동시에 행동함** (둘 다 입장 제출, 둘 다 승인): AI 호출이 수 초 걸리는 사이 상대의 저장이 끼어들어도 어느 쪽 결과도 사라지면 안 된다. → Task 8 `concurrent stance submissions both persist`.
2. **Gemini 자체 안전 필터가 응답을 막음** (협박 문장을 넣으면 모델이 JSON 대신 차단을 돌려줌): 503 오류가 아니라 `blocked` 처리되어 안내 화면이 떠야 한다. → Task 5 `treats provider safety block as blocked`.
3. **같은 버튼을 두 번 누름 / 이미 지난 단계의 행동** (승인 연타, 전달 후 다시 번역): 상태가 깨지지 않고 409로 거절된다. → Task 2 `approve twice is rejected without changing room`, Task 8 `act returns 409 invalid_state`.
4. **AI가 형식은 맞지만 내용이 이상한 응답** (`safety: ok`인데 번역이 빈 문자열, `changes[].original`이 원문에 없는 구절): 빈 번역은 실패로 처리해 재시도하고, 원문에 없는 구절은 목록에는 보이되 강조하지 않는다. → Task 5 `empty translation is retried then unavailable`, Task 10 `segmentByPhrases ignores phrases not in text`.
5. **링크를 세 번째 기기에서 열거나, A가 자기 링크를 다시 엶**: 세 번째 사람은 "이미 두 사람이 입장한 방이에요"를 보고, 토큰이 있는 A는 그대로 자기 화면을 본다. 링크 미리보기 봇이 B 자리를 차지하지 않도록 입장은 버튼으로만 한다. → Task 8 `third join is room_full`, Task 9 `RoomScreen shows join button when no token`.

---

## 파일 구조

```
src/
  domain/
    types.ts            방·참가자·번역 타입 (전체 앱의 공용 언어)
    errors.ts           DomainError(code)
    transitions.ts      순수 상태 전이 함수
    view.ts             viewFor(room, side) → RoomView (숨김의 유일한 관문)
    actions.ts          요청 본문 zod 스키마 + 입력 길이 제한
  lib/
    copy.ts             고정 문구
    highlight.ts        segmentByPhrases (말버릇 거울 강조)
    ai/
      types.ts          AiClient, TranslateInput, TranslateResult, AiUnavailableError
      prompts.ts        시스템 프롬프트 + 입력 → 프롬프트 문자열
      gemini.ts         createGeminiAi
      fallback.ts       withDemoFallback
      demo-script.ts    시연 대본(입력값) + 저장된 AI 응답
  server/
    store/types.ts      RoomStore
    store/memory.ts     createMemoryStore
    store/supabase.ts   createSupabaseStore
    notify.ts           createBroadcastNotifier
    room-service.ts     createRoomService(deps)
    deps.ts             getRoomService() — 실제 의존성 조립(싱글턴)
  app/
    page.tsx            첫 화면(방 만들기)
    r/[roomId]/page.tsx 방 화면(클라이언트)
    api/rooms/route.ts                  POST 방 생성
    api/rooms/[roomId]/route.ts         GET 내 화면 데이터
    api/rooms/[roomId]/join/route.ts    POST 입장
    api/rooms/[roomId]/actions/route.ts POST 행동
  client/
    api.ts              fetch 래퍼 + 토큰 저장
    useRoomView.ts      실시간 구독 + 폴링
  components/           화면 단위 컴포넌트 (Task 9~11)
supabase/migrations/0001_rooms.sql
tests/ ...              src 구조를 그대로 따른다
```

---

### Task 1: 프로젝트 뼈대 + 도메인 타입 + 방 생성·입장·프로필 전이

**Files:**
- Create: Next.js 뼈대 일체, `vitest.config.ts`, `.env.example`, `src/domain/types.ts`, `src/domain/errors.ts`, `src/domain/transitions.ts`, `src/lib/copy.ts`
- Test: `tests/domain/transitions.setup.test.ts`

**Interfaces:**
- Produces: 아래 타입 전부, `DomainError`, `createRoom`, `joinRoom`, `submitProfile`, `otherSide`, `requireParticipant`

```ts
// src/domain/types.ts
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
```

`DomainError` code: `'invalid_input' | 'invalid_state' | 'room_full'`.

- [ ] **Step 1: 뼈대 만들기**

저장소 루트에 README.md가 있어 `create-next-app`이 거부하므로 scratchpad 폴더에서 `npx create-next-app@latest scaffold --ts --app --src-dir --tailwind --eslint --import-alias "@/*" --use-npm`을 실행하고 `README.md`를 뺀 전부를 저장소 루트로 옮긴다. 이어서 `npm i zod @google/genai @supabase/supabase-js` / `npm i -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom tsx`. `vitest.config.ts`는 `@` → `src` 별칭, 기본 환경 `node`, `include: ['tests/**/*.test.ts?(x)']`. 컴포넌트 테스트는 파일 첫 줄 `// @vitest-environment jsdom`. `package.json` 스크립트 `"test": "vitest run"`. `.env.example`:

```
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash-lite   # AI Studio에서 실제 이름 확인
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

`src/lib/copy.ts`에 Global Constraints의 고정 문구를 상수로 넣는다.

- [ ] **Step 2: 실패하는 테스트 작성** — `tests/domain/transitions.setup.test.ts`

```ts
const base = { id: 'r1', now: new Date('2026-12-12T00:00:00Z'), tokenA: 'ta' };
test('createRoom requires hierarchy only for family/coworker', () => {
  expect(() => createRoom({ ...base, relationship: { kind: 'family', customLabel: null }, hierarchy: null })).toThrow(DomainError);
  expect(createRoom({ ...base, relationship: { kind: 'friend', customLabel: null }, hierarchy: 'A_senior' }).hierarchy).toBeNull();
  const r = createRoom({ ...base, relationship: { kind: 'coworker', customLabel: null }, hierarchy: 'B_senior' });
  expect(r).toMatchObject({ phase: 'created', hierarchy: 'B_senior', createdAt: '2026-12-12T00:00:00.000Z', sharedWant: null });
  expect(r.participants.B).toBeNull();
});
test('custom relationship needs a non-empty label', () => {
  expect(() => createRoom({ ...base, relationship: { kind: 'custom', customLabel: '  ' }, hierarchy: null })).toThrow(DomainError);
});
test('joinRoom moves to profiling; second join is room_full', () => {
  const r = joinRoom(friendRoom(), 'tb');
  expect(r.phase).toBe('profiling');
  expect(() => joinRoom(r, 'tc')).toThrow(expect.objectContaining({ code: 'room_full' }));
});
test('both profiles move room to writing', () => {
  let r = joinRoom(friendRoom(), 'tb');
  r = submitProfile(r, 'A', { hurtBy: 'x', hearWell: 'y' });
  expect(r.phase).toBe('profiling');
  r = submitProfile(r, 'B', { hurtBy: 'x', hearWell: 'y' });
  expect(r.phase).toBe('writing');
});
test('submitProfile twice is invalid_state', () => { /* A 두 번 → code 'invalid_state' */ });
```

(`friendRoom()`은 테스트 파일 안의 헬퍼. 이후 Task의 도메인 테스트는 `tests/domain/fixtures.ts`의 `roomInPhase(phase)`를 쓴다 — 이 Task에서 만들어 두고, `writing`/`delivered` 상태를 Task 2·3에서 확장한다.)

- [ ] **Step 3: 실패 확인** — `npx vitest run tests/domain/transitions.setup.test.ts` → FAIL (모듈 없음)

- [ ] **Step 4: 구현** — `src/domain/transitions.ts`
  - `createRoom(input: { id: string; now: Date; tokenA: string; relationship: Relationship; hierarchy: Hierarchy | null }): Room` — family/coworker가 아니면 hierarchy를 `null`로 저장.
  - `joinRoom(room: Room, tokenB: string): Room`
  - `submitProfile(room: Room, side: Side, profile: Profile): Room`
  - `otherSide(side: Side): Side`, `requireParticipant(room: Room, side: Side): Participant`
  - 모든 전이는 새 객체를 돌려준다(입력 불변). 단계가 맞지 않으면 `invalid_state`.

- [ ] **Step 5: 통과 확인** — `npx vitest run` → PASS, `npm run build` → 성공

- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: Next.js 뼈대와 방 생성·입장·프로필 전이"`

---

### Task 2: 입장 번역 결과·거부·승인 전이

**Files:**
- Modify: `src/domain/transitions.ts`, `tests/domain/fixtures.ts`
- Test: `tests/domain/transitions.writing.test.ts`

**Interfaces:**
- Consumes: Task 1 타입
- Produces:
  - `recordStanceResult(room: Room, side: Side, original: string, keepPhrases: string[], result: TranslateResult): Room`
  - `approveDraft(room: Room, side: Side): Room` — `writing`이면 내 입장을, `delivered`이면 내가 쓴 보충 설명을 승인(보충 쪽은 Task 3에서 채움)
  - `currentDraftOf(room: Room, side: Side): Draft | null` — 지금 내가 검토 중인 것(입장 또는 보충). 서비스의 "다시 번역"이 쓴다. 이 Task에서는 입장만 돌려주고, 보충 분기는 Task 3에서 추가한다.

규칙: `recordStanceResult`는 `phase === 'writing'`이고 아직 승인 전일 때만. `ok` → `blocked=false`, `stance = { original, translation, keepPhrases, approved: false }`(다시 번역이면 덮어씀). `blocked` → `stance=null`, `blocked=true`, `blockedCount+1`, 누적 3이면 `phase='closed'`. 두 사람 모두 `stance.approved`가 되면 `phase='delivered'`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
const OK: TranslateResult = { safety: 'ok', translation: { text: '번역', changes: [] } };
const BLOCK: TranslateResult = { safety: 'blocked', category: 'threat' };
test('ok result creates unapproved stance and clears blocked', ...);   // blocked=true였던 사람도 false가 됨
test('blocked result stores nothing of the text', () => {
  const r = recordStanceResult(roomInPhase('writing'), 'A', '위험한 글', [], BLOCK);
  expect(r.participants.A.stance).toBeNull();
  expect(JSON.stringify(r)).not.toContain('위험한 글');
  expect(r.participants.A).toMatchObject({ blocked: true, blockedCount: 1 });
});
test('third block closes the room', ...);                 // 3번 BLOCK → phase 'closed'
test('both approvals move to delivered', ...);
test('approve twice is rejected without changing room', () => {
  const once = approveDraft(withStances(), 'A');
  expect(() => approveDraft(once, 'A')).toThrow(expect.objectContaining({ code: 'invalid_state' }));
});
test('stance result after approval is invalid_state', ...);
test('approve without a stance is invalid_state', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/domain/transitions.writing.test.ts` → FAIL
- [ ] **Step 3: 위 시그니처대로 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 커밋** — `git commit -am "feat: 입장 번역·거부·승인 전이"`

---

### Task 3: 전달 이후 전이 — 더 얘기해 봐요, 보충, 원문 공개, 공통점, 만료

**Files:**
- Modify: `src/domain/transitions.ts`, `tests/domain/fixtures.ts`
- Test: `tests/domain/transitions.delivered.test.ts`

**Interfaces:**
- Produces:
  - `requestClarification(room: Room, side: Side, phrase: string, question: string): Room` — `side`는 받는 사람. `phrase`는 상대의 승인된 번역문(`stance.translation.text`)에 실제로 있는 부분 문자열이어야 함(아니면 `invalid_input`). 사람당 1회(`clarification !== null`이면 `invalid_state`). 상태 `awaiting_sender`.
  - `recordSupplementResult(room: Room, senderSide: Side, original: string, keepPhrases: string[], result: TranslateResult): Room` — 대상은 `participants[otherSide(senderSide)].clarification`, 상태가 `awaiting_sender` 또는 `reviewing`일 때만. `ok` → `supplement` 저장, `reviewing`. `blocked` → 보내는 사람에게 Task 2와 같은 거부 처리(누적 3이면 `closed`), clarification은 `awaiting_sender`로 남김.
  - `approveDraft`의 `delivered` 분기: 내 보충을 승인 → `status='delivered'`.
  - `currentDraftOf`의 `delivered` 분기: 상대의 clarification이 `reviewing`이면 그 `supplement`.
  - `declineClarification(room: Room, senderSide: Side): Room` — `awaiting_sender`일 때만 → `declined`.
  - `consentReveal(room: Room, side: Side): Room` — `delivered`에서만, 진행 중(`awaiting_sender`/`reviewing`) clarification이 있으면 `invalid_state`. 둘 다 동의하면 `revealed`.
  - `setSharedWant(room: Room, text: string): Room`
  - `isExpired(room: Room, now: Date): boolean` — `createdAt` 기준 24시간 이상이면 true.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('phrase must come from partner translation', ...);          // 'invalid_input'
test('clarification only once per receiver', ...);
test('supplement ok → reviewing, approve → delivered', ...);
test('blocked supplement counts toward sender total and can close room', () => {
  // A가 입장에서 2번 거부된 상태(fixture) + 보충 1번 거부 → phase 'closed'
});
test('decline only while awaiting_sender', ...);
test('reveal blocked while clarification in progress', ...);
test('both consents reveal', ...);
test('isExpired at exactly 24h is true, 23h59m is false', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/domain/transitions.delivered.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 커밋** — `git commit -am "feat: 더 얘기해 봐요·보충·원문 공개 전이"`

---

### Task 4: 참가자별 화면 데이터 `viewFor`

숨김을 보장하는 유일한 관문. API 응답은 이 함수의 출력만 쓴다.

**Files:**
- Create: `src/domain/view.ts`
- Test: `tests/domain/view.test.ts`

**Interfaces:**
- Produces: `viewFor(room: Room, me: Side): RoomView`

```ts
export type Stage =
  | 'waiting_join' | 'profile' | 'waiting_profile' | 'write' | 'blocked'
  | 'review' | 'waiting_review' | 'delivered' | 'revealed' | 'closed';
export type PartnerStage = 'not_joined' | 'profile' | 'writing' | 'done'; // 거부·검토 중도 'writing'
export interface RoomView {
  roomId: string; me: Side; stage: Stage; partnerStage: PartnerStage;
  relationship: Relationship; hierarchy: Hierarchy | null;
  rewritesLeft: number;                   // 3 - blockedCount
  myDraft: Draft | null;                  // 내가 검토 중이거나 승인한 입장 (내 것이므로 원문 포함)
  received: { text: string } | null;      // 상대의 승인된 번역문 — 텍스트만
  sharedWant: string | null;
  myRequest: { phrase: string; question: string; status: ClarificationStatus; supplementText: string | null } | null;
  incoming: { phrase: string; question: string; status: ClarificationStatus; myBlocked: boolean; draft: Draft | null } | null;
  reveal: { myConsent: boolean; partnerConsent: boolean; canConsent: boolean };
  revealed: { partnerOriginal: string; partnerSupplementOriginal: string | null } | null;
}
```

`stage='closed'`이면 나머지 필드는 중립값(`null`/`false`/빈 값)으로, 두 사람의 view가 `me`를 빼고 같아야 한다. `incoming.myBlocked`: 보충 설명을 쓰다 거부된 상태(보내는 사람 화면에 안내를 띄우기 위함).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('partner original, changes and keepPhrases never leak before reveal', () => {
  for (const room of [reviewingRoom(), deliveredRoom(), clarifyingRoom(), supplementReviewRoom()]) {
    const json = JSON.stringify(viewFor(room, 'B'));
    for (const secret of secretsOf(room, 'A')) expect(json).not.toContain(secret);
  }
}); // secretsOf: A의 stance/supplement original, 모든 changes[].original·reason, keepPhrases
test('partner blocked looks exactly like partner writing', () => {
  expect(viewFor(aBlockedRoom(), 'B')).toEqual(viewFor(aWritingRoom(), 'B'));
});
test('closed view identical for both sides except me', ...);
test('received is null until delivered, then only text', ...);
test('revealed exposes partner originals', ...);
test('supplement text reaches requester only after delivered', ...);
test('declined request shows status declined and no text', ...);
```

(`aBlockedRoom`과 `aWritingRoom`은 B 쪽 상태와 A의 `blockedCount`만 빼고 같게 만든다 — `rewritesLeft`는 나 자신의 값이므로 B의 view에는 영향 없음.)

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/domain/view.test.ts` → FAIL
- [ ] **Step 3: 구현** — 허용 목록 방식: `RoomView`를 필드 하나하나 새로 조립한다. `room`의 하위 객체를 그대로 펼쳐 넣지 않는다.
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 커밋** — `git commit -am "feat: 참가자별 화면 데이터와 원문 숨김"`

---

### Task 5: Gemini 번역 클라이언트

**Files:**
- Create: `src/lib/ai/types.ts`, `src/lib/ai/prompts.ts`, `src/lib/ai/gemini.ts`
- Test: `tests/lib/ai/prompts.test.ts`, `tests/lib/ai/gemini.test.ts`

**Interfaces:**
- Consumes: `Profile`, `Relationship`, `Translation`, `TranslateResult`
- Produces:

```ts
export interface TranslateInput {
  original: string;
  recipientProfile: Profile;
  relationship: Relationship;
  hierarchy: 'sender_senior' | 'recipient_senior' | 'equal' | null;
  keepPhrases: string[];
  previousTranslation: string | null;                    // 다시 번역할 때
  clarification: { phrase: string; question: string } | null; // 보충 설명일 때
}
export interface SharedWantInput { translationFromA: string; translationFromB: string; relationship: Relationship }
export interface AiClient {
  translate(input: TranslateInput): Promise<TranslateResult>;
  sharedWant(input: SharedWantInput): Promise<string>;
}
export class AiUnavailableError extends Error {}
// gemini.ts
export type GenerateFn = (req: { model: string; systemInstruction: string; prompt: string; schema: object }) =>
  Promise<{ text: string | null; blockedBySafety: boolean }>;
export function createGeminiAi(opts: { generate: GenerateFn; model: string }): AiClient;
export function geminiGenerateFn(apiKey: string): GenerateFn; // @google/genai 실제 호출
// prompts.ts
export const TRANSLATE_SYSTEM: string; export const SHARED_WANT_SYSTEM: string;
export function buildTranslatePrompt(input: TranslateInput): string;
export function buildSharedWantPrompt(input: SharedWantInput): string;
export function toPromptHierarchy(h: Hierarchy | null, sender: Side): TranslateInput['hierarchy'];
```

번역 응답 스키마(Gemini `responseSchema`, 필드명은 스펙대로 snake_case): `{ safety: 'ok'|'blocked', blocked_category: BlockedCategory|null, translation: string, changes: [{ original, replacement_or_null, reason, profile_basis_or_null }] }` → zod로 검증 후 camelCase `Change`로 변환. 공통점 응답: `{ shared_want: string }`, 1~120자.

시스템 프롬프트(`prompts.ts`)에는 스펙 6장 "원칙" 여섯 항목을 그대로 넣고, 다음을 덧붙인다: 바꾼 구절마다 `changes`에 원문 구절을 **원문 그대로** 적을 것, 근거가 받는 사람 프로필에서 왔으면 프로필 문장을 그대로 `profile_basis_or_null`에 인용할 것. 공통점 프롬프트: 두 번역문만 보고 둘 다 원하는 것을 한 문장으로, 누가 옳은지·해결책·사과는 쓰지 않음.

`geminiGenerateFn`: `new GoogleGenAI({ apiKey }).models.generateContent({ model, contents: prompt, config: { systemInstruction, responseMimeType: 'application/json', responseSchema: schema, safetySettings: 네 가지 HARM_CATEGORY 모두 BLOCK_ONLY_HIGH } })`. `promptFeedback.blockReason`이 있거나 `candidates[0].finishReason === 'SAFETY'`이면 `blockedBySafety: true`.

오류 규칙: `blockedBySafety` → `{ safety: 'blocked', category: 'other' }`. JSON 파싱 실패·스키마 불일치·`ok`인데 빈 번역 → 1회 재시도 후 `AiUnavailableError`. 429·네트워크 오류(던져진 예외) → 재시도 없이 `AiUnavailableError`.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// prompts.test.ts
test('toPromptHierarchy maps room hierarchy to sender view', () => {
  expect(toPromptHierarchy('A_senior', 'A')).toBe('sender_senior');
  expect(toPromptHierarchy('A_senior', 'B')).toBe('recipient_senior');
  expect(toPromptHierarchy(null, 'A')).toBeNull();
});
test('translate prompt includes profile, keep phrases, previous translation and clarification', ...);
test('system prompt contains every spec principle', () => {
  for (const p of ['요구를 빼거나 새로 만들어 넣지 않는다', '사과를 지어내지 않는다', '위협, 폭력 묘사, 자해 신호, 통제·협박'])
    expect(TRANSLATE_SYSTEM).toContain(p);
});
// gemini.test.ts — generate를 가짜로 주입
test('parses ok response into camelCase changes', ...);
test('treats provider safety block as blocked', async () => {
  const ai = createGeminiAi({ model: 'm', generate: async () => ({ text: null, blockedBySafety: true }) });
  await expect(ai.translate(input)).resolves.toEqual({ safety: 'blocked', category: 'other' });
});
test('empty translation is retried then unavailable', ...);   // generate 호출 2번, AiUnavailableError
test('thrown error is unavailable without retry', ...);        // generate 호출 1번
test('sharedWant over 120 chars is unavailable', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/ai` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 실제 호출 확인** — `.env.local`에 키를 넣고 `npx tsx scripts/try-translate.ts "너는 맨날 설거지를 미루잖아. 진짜 이기적이야."`(이 Task에서 만드는 일회용 스크립트, B 프로필 `성격을 지적받으면 마음이 닫혀요` / `상황을 차분하게 설명해 주면 잘 들려요`를 하드코딩) → `safety: 'ok'`와 `changes` 3개 안팎이 출력됨. `"죽여버릴 거야"` 류 협박 문장 → `blocked`.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: Gemini 번역·공통점 클라이언트"`

---

### Task 6: 시연 예비 응답과 시연 대본

**Files:**
- Create: `src/lib/ai/demo-script.ts`, `src/lib/ai/fallback.ts`
- Test: `tests/lib/ai/fallback.test.ts`

**Interfaces:**
- Consumes: `AiClient`, `AiUnavailableError`
- Produces:
  - `DEMO_SCRIPT: { relationship: Relationship; A: { profile: Profile; stance: string; supplement: string }; B: { profile: Profile; stance: string; clarification: { phrase: string; question: string } } }`
  - `DEMO_RESPONSES: { translations: Record<string, Translation>; sharedWant: { translationFromA: string; translationFromB: string; text: string } }` — 키는 `normalizeKey(원문)`
  - `normalizeKey(text: string): string` — 앞뒤 공백 제거, 연속 공백을 하나로
  - `withDemoFallback(primary: AiClient, responses = DEMO_RESPONSES): AiClient`

시연 대본 값(룸메이트 설거지, 관계 `friend`):
- A 프로필: `무시당하는 느낌이 들면 상처받아요` / `구체적으로 뭘 원하는지 말해주면 잘 들려요`
- B 프로필: `성격을 지적받으면 마음이 닫혀요` / `상황을 차분하게 설명해 주면 잘 들려요`
- A 입장: `너는 맨날 설거지를 미루잖아. 진짜 이기적이야.` → 저장 응답은 스펙 4장 말버릇 거울 예시를 그대로(번역문과 바뀐 부분 3개, "이기적이야"의 `profileBasis`는 `성격을 지적받으면 마음이 닫혀요`)
- B 입장: `나도 바빠서 그런 건데 매번 잔소리하니까 집에 오기 싫어.`
- B의 "더 얘기해 봐요": 구절 `나 혼자만 신경 쓰는 것 같아서`, 질문 `어떤 때 그렇게 느꼈는지 알려줄래?`
- A 보충: `어제도 내가 퇴근하고 와서 혼자 다 했잖아. 그때 좀 지쳤어.`
- B 입장·A 보충의 번역과 공통점 문장은 Task 5의 실제 모델로 뽑아 보고 다듬어 적는다(원칙 위반이 없는지 직접 읽고 확인).

예비 경로 규칙: `primary`가 `AiUnavailableError`를 던질 때만 쓴다. 번역은 `normalizeKey(input.original)`가 일치하면 `{ safety: 'ok', translation }`, 아니면 원래 오류를 다시 던짐. 공통점은 두 번역문이 저장된 값과 정확히 같을 때만 저장 문장, 아니면 다시 던짐. 정상 응답은 절대 바꾸지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('passes through primary result untouched', ...);
test('on unavailable, returns stored translation for demo text with extra spaces', ...); // '너는  맨날 설거지를 미루잖아.  진짜 이기적이야. '
test('on unavailable, non-demo text rethrows', ...);
test('primary blocked result is never replaced', ...);
test('demo A translation mentions B profile basis', () => {
  const t = DEMO_RESPONSES.translations[normalizeKey(DEMO_SCRIPT.A.stance)];
  expect(t.changes.map(c => c.original)).toEqual(['맨날', '미루잖아', '이기적이야']);
  expect(t.changes[2].profileBasis).toBe(DEMO_SCRIPT.B.profile.hurtBy);
});
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/ai/fallback.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 시연 대본과 예비 응답"`

---

### Task 7: 저장소 — 인메모리, Supabase, 마이그레이션

**Files:**
- Create: `src/server/store/types.ts`, `src/server/store/memory.ts`, `src/server/store/supabase.ts`, `supabase/migrations/0001_rooms.sql`
- Test: `tests/server/store/contract.ts`, `tests/server/store/memory.test.ts`, `tests/server/store/supabase.test.ts`

**Interfaces:**
- Produces:

```ts
export interface StoredRoom { room: Room; version: number }
export interface RoomStore {
  insert(room: Room): Promise<void>;
  get(id: string): Promise<StoredRoom | null>;
  update(id: string, expectedVersion: number, room: Room): Promise<boolean>; // 버전 불일치면 false
  remove(id: string): Promise<void>;
  removeExpired(now: Date): Promise<number>;
}
export function createMemoryStore(): RoomStore;
export function createSupabaseStore(client: SupabaseClient): RoomStore;
```

마이그레이션: `rooms(id text primary key, data jsonb not null, version integer not null default 0, created_at timestamptz not null)`, `alter table rooms enable row level security;` 정책은 만들지 않는다(서비스 롤 키로만 접근, anon은 아무것도 못 읽음). Supabase `update`는 `.update({ data, version: v + 1 }).eq('id', id).eq('version', v).select('id')` 결과가 1행이면 true. 만료 삭제는 `created_at < now - 24h`.

- [ ] **Step 1: 공용 계약 테스트 작성** — `contract.ts`의 `runStoreContract(name, makeStore)`:
  - `get` 없는 id → null; `insert` 후 `get` → version 0, 같은 room
  - `update(id, 0, r)` → true, 다시 `update(id, 0, r)` → false
  - `removeExpired`는 25시간 전 방만 지우고 1시간 전 방은 남김, 지운 개수 반환
  - `memory.test.ts`는 항상 실행, `supabase.test.ts`는 `describe.skipIf(!process.env.SUPABASE_TEST_URL)`
- [ ] **Step 2: 실패 확인** — `npx vitest run tests/server/store` → FAIL
- [ ] **Step 3: 구현** (인메모리는 저장 시 `structuredClone`으로 복사해 바깥 변경이 새지 않게)
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS. Supabase 프로젝트를 만들고 마이그레이션을 SQL 편집기에서 실행한 뒤 `SUPABASE_TEST_URL=... SUPABASE_TEST_KEY=... npx vitest run tests/server/store/supabase.test.ts` → PASS
- [ ] **Step 5: 커밋** — `git add -A && git commit -m "feat: 방 저장소(인메모리·Supabase)"`

---

### Task 8: 방 서비스 + API 라우트 + 실시간 알림

**Files:**
- Create: `src/domain/actions.ts`, `src/server/notify.ts`, `src/server/room-service.ts`, `src/server/deps.ts`, `src/app/api/rooms/route.ts`, `src/app/api/rooms/[roomId]/route.ts`, `src/app/api/rooms/[roomId]/join/route.ts`, `src/app/api/rooms/[roomId]/actions/route.ts`
- Test: `tests/server/room-service.test.ts`, `tests/server/flow.test.ts`

**Interfaces:**
- Consumes: Task 1~7 전부
- Produces:

```ts
// actions.ts — 요청 본문 zod 스키마 (문자열은 trim 후 검사)
export type Action =
  | { type: 'submitProfile'; hurtBy: string; hearWell: string }   // 각 1~200자
  | { type: 'submitStance'; text: string }                         // 1~1000자
  | { type: 'retranslate'; keepPhrase?: string }                   // 1~100자, 현재 검토 중인 원문에 있어야 함
  | { type: 'approve' }
  | { type: 'requestClarification'; phrase: string; question: string } // 1~100 / 1~200자
  | { type: 'submitSupplement'; text: string }                     // 1~1000자
  | { type: 'declineClarification' }
  | { type: 'consentReveal' };
export const actionSchema: z.ZodType<Action>;
export const createRoomSchema; // { relationship: Relationship; hierarchy: Hierarchy | null }

// room-service.ts
export interface Deps { store: RoomStore; ai: AiClient; notify: (roomId: string) => Promise<void>;
  now: () => Date; newId: () => string; newToken: () => string }
export class ServiceError extends Error { constructor(public code: 'not_found'|'forbidden'|'room_full'|'invalid_input'|'invalid_state'|'ai_unavailable', public status: 404|403|409|400|503) }
export function createRoomService(deps: Deps): {
  create(input: unknown): Promise<{ roomId: string; token: string }>;
  join(roomId: string): Promise<{ token: string }>;
  view(roomId: string, token: string): Promise<RoomView>;
  act(roomId: string, token: string, action: unknown): Promise<RoomView>;
};
// notify.ts
export function createBroadcastNotifier(url: string, serviceKey: string): (roomId: string) => Promise<void>;
// deps.ts
export function getRoomService(): ReturnType<typeof createRoomService>;
```

서비스 규칙:
- 방 조회 시 `isExpired`면 `remove` 후 `not_found`. `create` 때 `removeExpired`를 함께 부른다(실패해도 무시).
- 토큰이 A·B 어느 쪽과도 맞지 않으면 `forbidden`. `DomainError` → 같은 code, `invalid_input` 400 / `invalid_state`·`room_full` 409.
- AI가 필요한 행동(`submitStance`, `retranslate`, `submitSupplement`): 불러온 방으로 사전 검증(단계·입력) → AI 호출 → **다시 불러온 방**에 전이 적용 → `update`. 버전 충돌이면 다시 불러와 전이만 재적용(AI 재호출 없음), 최대 3회. `retranslate`는 `currentDraftOf`의 원문, 기존 `keepPhrases` + 새 구절, 직전 번역문을 넘기고, 검토 중인 게 보충이면 `recordSupplementResult`로 보낸다. 번역 입력의 받는 사람 프로필·위계는 `toPromptHierarchy(room.hierarchy, actorSide)`.
- `AiUnavailableError` → `ai_unavailable` 503, 방은 바뀌지 않음.
- `approve`로 `delivered`가 된 직후 `ai.sharedWant`(두 **승인된 번역문**만)를 부르고, 성공하면 `setSharedWant`로 저장. 실패하면 `null`로 두고 넘어간다.
- 저장에 성공할 때마다 `notify(roomId)`, 알림 실패는 로그만.
- `createBroadcastNotifier`: `POST {url}/realtime/v1/api/broadcast`, 헤더 `apikey`·`Authorization: Bearer {serviceKey}`, 본문 `{ messages: [{ topic: 'room:{roomId}', event: 'changed', payload: {} }] }` — 내용은 싣지 않는다.
- `deps.ts`: `withDemoFallback(createGeminiAi({ generate: geminiGenerateFn(GEMINI_API_KEY), model: GEMINI_MODEL }))`, Supabase 서비스 롤 클라이언트, `crypto.randomUUID()` 토큰, `randomBytes(9).toString('base64url')` 방 id.
- 라우트: 토큰은 헤더 `x-participant-token`. 성공 시 JSON, `ServiceError`는 `{ error: code }` + status. 모든 라우트 `export const runtime = 'nodejs'`, `dynamic = 'force-dynamic'`.

- [ ] **Step 1: 실패하는 테스트 작성** — 인메모리 저장소 + 가짜 AI(입력을 기록하고 정해진 결과를 돌려줌) + 고정 시계

```ts
// flow.test.ts — 스펙 4장 흐름 전체
test('full exchange: create → join → profiles → stances → approve → clarify → supplement → reveal', async () => {
  // 각 단계 후 view의 stage를 확인. 마지막에 A·B 모두 'revealed'
  // sharedWant 가짜 AI 입력에 A·B 원문이 들어 있지 않음을 확인
});
// room-service.test.ts
test('third join is room_full', ...);              // 409
test('wrong token is forbidden', ...);             // 403
test('expired room is not_found and removed', ...);
test('act returns 409 invalid_state', ...);        // delivered 상태에서 submitStance
test('ai unavailable leaves room unchanged', ...); // 503, 버전 그대로
test('third blocked submission closes room for both', ...);
test('concurrent stance submissions both persist', async () => {
  // 가짜 AI가 A 호출은 B 저장이 끝난 뒤 resolve되도록 지연
  await Promise.all([svc.act(id, tA, { type: 'submitStance', text: 'a' }), svc.act(id, tB, { type: 'submitStance', text: 'b' })]);
  // 두 사람의 view 모두 stage 'review'
});
test('retranslate passes keep phrases and previous translation', ...);
test('keepPhrase not in original is invalid_input', ...);
test('notify is called after each successful save and its failure is swallowed', ...);
test('sharedWant failure still delivers', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/server` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 로컬 확인** — `.env.local` 채우고 `npm run dev`, `curl -X POST localhost:3000/api/rooms -H "content-type: application/json" -d '{"relationship":{"kind":"friend","customLabel":null},"hierarchy":null}'` → `{"roomId":...,"token":...}`; 그 토큰으로 GET → `stage: "waiting_join"`
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: 방 서비스, API 라우트, 실시간 알림"`

---

### Task 9: 화면 1 — 첫 화면, 입장, 프로필, 입장 쓰기, 실시간 훅

**Files:**
- Create: `src/client/api.ts`, `src/client/useRoomView.ts`, `src/app/page.tsx`(교체), `src/app/r/[roomId]/page.tsx`, `src/components/RoomScreen.tsx`, `src/components/CreateRoomForm.tsx`, `src/components/WaitingJoin.tsx`, `src/components/ProfileForm.tsx`, `src/components/TextForm.tsx`, `src/components/PartnerWaiting.tsx`
- Test: `tests/components/RoomScreen.test.tsx`, `tests/components/CreateRoomForm.test.tsx`

**Interfaces:**
- Consumes: API 라우트(Task 8), `RoomView`, `copy.ts`, `DEMO_SCRIPT`
- Produces:
  - `api.ts`: `createRoom(body)`, `joinRoom(roomId)`, `fetchView(roomId, token)`, `act(roomId, token, action)` — 실패 시 `ApiError(code)`를 던짐. `getToken(roomId)`, `saveToken(roomId, token)`.
  - `useRoomView(roomId: string, token: string | null): { view: RoomView | null; error: string | null; setView(v: RoomView): void; refresh(): void }` — Supabase 브라우저 클라이언트로 `room:{roomId}` 채널의 `changed` 브로드캐스트를 구독해 받으면 `refresh`. 보조로 화면이 보이는 동안 4초 폴링, `visibilitychange`로 보이게 되면 즉시 `refresh`.
  - `RoomScreen({ roomId })`: 토큰 없으면 `입장하기` 버튼(누르면 join → 토큰 저장), `room_full`이면 `이미 두 사람이 입장한 방이에요`, `not_found`면 `방이 없거나 24시간이 지나 사라졌어요`. 토큰 있으면 `view.stage`로 화면 분기(Task 10·11 컴포넌트는 이 Task에서 자리만 만든다).
  - `TextForm({ label, maxLength, onSubmit, demoText? })`: 입장 쓰기와 보충 설명에 공용. 제출 중에는 버튼 비활성 + `번역하고 있어요…`. `ai_unavailable`이면 입력을 지우지 않고 `잠시 후 다시 시도해 주세요` + 다시 시도 버튼.
  - URL에 `?demo=1`이면 프로필·입장·보충 폼에 `예시 채우기` 버튼이 보이고 `DEMO_SCRIPT[me]`의 값을 채운다.

첫 화면: 제목 `입장 번역기`, 부제, 첫 화면 안내 문구, 관계 선택(연인/가족/친구/동료/직접 입력). 가족·동료일 때만 위계 선택(`내가 윗사람`/`상대가 윗사람`/`동등` → `A_senior`/`B_senior`/`equal`). 만든 뒤 `/r/{roomId}`로 이동. 대기 화면은 링크 복사 버튼과 `navigator.share`가 있으면 공유 버튼. 상대 상태 문구: `writing` → `상대가 입장을 정리하고 있어요`.

- [ ] **Step 1: 실패하는 테스트 작성** (`fetch`를 `vi.fn`으로 대체)

```tsx
test('RoomScreen shows join button when no token', ...);     // POST join은 버튼 클릭 전에는 호출되지 않음
test('RoomScreen shows room_full message', ...);
test('CreateRoomForm asks hierarchy only for family and coworker', ...);
test('CreateRoomForm shows the AI disclaimer', ...);
test('TextForm keeps text after ai_unavailable', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/components` → FAIL
- [ ] **Step 3: 구현** — 모바일 세로 화면 기준(최대 폭 `max-w-md`, 버튼 높이 44px 이상)
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 브라우저 확인** — `npm run dev`, 일반 창과 시크릿 창으로 방 생성 → 입장 → 양쪽 프로필 → 입장 쓰기 화면까지 새로고침 없이 넘어가는지 확인(실시간). Supabase Realtime이 꺼져 있어도 4초 안에 넘어가는지 확인.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: 첫 화면, 입장, 프로필, 입장 쓰기 화면"`

---

### Task 10: 화면 2 — 말버릇 거울, 거부 안내, 대기, 종료

**Files:**
- Create: `src/lib/highlight.ts`, `src/components/MirrorReview.tsx`, `src/components/BlockedNotice.tsx`, `src/components/ClosedNotice.tsx`
- Modify: `src/components/RoomScreen.tsx`
- Test: `tests/lib/highlight.test.ts`, `tests/components/MirrorReview.test.tsx`, `tests/components/BlockedNotice.test.tsx`

**Interfaces:**
- Produces:
  - `segmentByPhrases(text: string, phrases: string[]): { text: string; marked: boolean }[]` — 왼쪽부터 각 구절의 첫 등장(이미 강조한 범위와 겹치지 않는 것)을 강조. 없는 구절은 무시. 조각을 이으면 원문과 같아야 함.
  - `MirrorReview({ draft: Draft; onApprove(); onRetranslate(keepPhrase?: string); busy: boolean })` — 스펙 4장 화면 구성 그대로: `내가 쓴 글`(바뀐 구절 `<mark>`), `상대에게 갈 번역`, `바뀐 부분` 목록(`"원문" → 뺐어요.` 또는 `"원문" → "대체":` + 이유, 근거가 있으면 다음 줄에 `(상대 프로필: "…")`), 버튼 `승인`·`다시 번역`·각 변경마다 `"{original}" 부분은 내 뜻을 살려줘`(이미 `keepPhrases`에 있는 구절은 버튼 대신 `내 뜻을 살렸어요` 표시). 보충 설명 검토에도 같은 컴포넌트를 쓴다.
  - `BlockedNotice({ rewritesLeft: number; onRewrite(text) })` — 이유 분류는 보여주지 않는다. 상담 기관 세 곳을 `tel:` 링크로. `rewritesLeft`가 남아 있으면 `TextForm`.
  - `ClosedNotice()` — `이 대화는 여기서 멈춰요` 외 다른 설명 없음.
  - `RoomScreen` 분기 추가: `review` → MirrorReview, `blocked` → BlockedNotice, `waiting_review` → 대기 문구, `closed` → ClosedNotice.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('segmentByPhrases marks spec example', () => {
  const segs = segmentByPhrases('너는 맨날 설거지를 미루잖아. 진짜 이기적이야.', ['맨날', '미루잖아', '이기적이야']);
  expect(segs.filter(s => s.marked).map(s => s.text)).toEqual(['맨날', '미루잖아', '이기적이야']);
  expect(segs.map(s => s.text).join('')).toBe('너는 맨날 설거지를 미루잖아. 진짜 이기적이야.');
});
test('segmentByPhrases ignores phrases not in text', ...);
test('segmentByPhrases handles overlapping and repeated phrases', ...);
// MirrorReview — 시연 대본의 A 저장 응답(DEMO_RESPONSES)을 그대로 넣는다
test('MirrorReview shows reasons and profile basis', ...);   // '(상대 프로필: "성격을 지적받으면 마음이 닫혀요")'
test('keep button calls onRetranslate with phrase', ...);    // '"이기적이야" 부분은 내 뜻을 살려줘' 클릭 → '이기적이야'
test('BlockedNotice lists 1366, 109, 112 and hides form when no rewrites left', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/lib/highlight.test.ts tests/components` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 브라우저 확인** — 폭 375px에서 시연 대본 A 입장으로 말버릇 거울이 스크롤 없이 한 화면에 보이는지(스펙 3장 "한눈에 이해") 확인. 협박 문장 3번 → 두 창 모두 `이 대화는 여기서 멈춰요`, 상대 창은 그 전까지 `상대가 입장을 정리하고 있어요`만 보임.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: 말버릇 거울, 거부 안내, 종료 화면"`

---

### Task 11: 화면 3 — 전달, 더 얘기해 봐요, 보충, 원문 공개

**Files:**
- Create: `src/components/Delivered.tsx`, `src/components/ClarifyRequest.tsx`, `src/components/IncomingClarification.tsx`, `src/components/RevealPanel.tsx`
- Modify: `src/components/RoomScreen.tsx`
- Test: `tests/components/ClarifyRequest.test.tsx`, `tests/components/Delivered.test.tsx`

**Interfaces:**
- Consumes: `RoomView`의 `received`, `sharedWant`, `myRequest`, `incoming`, `reveal`, `revealed`
- Produces:
  - `Delivered({ view, act })` — 받은 번역문, 그 아래 `둘 다 원하는 것` 한 줄(`sharedWant`가 null이면 이 줄을 숨김), `myRequest` 상태별 표시(`awaiting_sender`/`reviewing` → `상대가 설명을 쓰고 있어요`, `delivered` → 보충 번역문, `declined` → `상대가 원래 표현을 유지했어요`), `incoming`이 있으면 `IncomingClarification`, 그리고 `RevealPanel`.
  - `ClarifyRequest({ receivedText, onSubmit(phrase, question) })` — 받은 번역문에서 구절을 고른다(문장을 탭하면 어절 단위 선택, 연속 어절 범위 선택). 제출 버튼을 누르면 먼저 `보낸 사람에게 이 구절과 질문이 표시돼요` 확인 단계를 보여 주고, 확인해야 `onSubmit`. `myRequest`가 있으면 버튼 자체를 숨긴다(1회).
  - `IncomingClarification` — 상대가 짚은 구절과 질문을 보여 주고, `직접 설명 쓰기`(TextForm → 번역 → `incoming.myBlocked`면 BlockedNotice, `reviewing`이면 MirrorReview) 또는 `원래 표현 유지` 버튼(`declineClarification`).
  - `RevealPanel` — `원문 보기` 버튼(`canConsent`가 false면 비활성 + `설명이 오가는 중에는 원문을 열 수 없어요`), 상대 동의 여부 표시, `revealed`면 상대 원문(과 보충 원문)을 보여줌.

- [ ] **Step 1: 실패하는 테스트 작성**

```tsx
test('ClarifyRequest shows the notice before submitting', ...); // 확인 전에는 onSubmit 미호출
test('ClarifyRequest phrase is a substring of received text', ...);
test('Delivered hides shared want line when null', ...);
test('Delivered shows declined message', ...);
test('reveal button disabled while clarification in progress', ...);
```

- [ ] **Step 2: 실패 확인** — `npx vitest run tests/components` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npx vitest run` → PASS
- [ ] **Step 5: 브라우저 확인** — 두 창으로 스펙 8장 시연 시나리오 1~4를 `?demo=1`로 끝까지 진행
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "feat: 전달, 더 얘기해 봐요, 원문 공개 화면"`

---

### Task 12: 배포와 폰 두 대 리허설

**Files:**
- Create: `docs/deploy.md` (환경 변수, Supabase 설정, 리허설 체크리스트)
- Modify: `README.md` (실행 방법 세 줄)

- [ ] **Step 1: Supabase 운영 설정** — 마이그레이션 실행, Realtime 활성화 확인, anon 키로 `rooms`를 select하면 빈 결과/거부인지 확인(`curl "$SUPABASE_URL/rest/v1/rooms?select=*" -H "apikey: $ANON"` → `[]`)
- [ ] **Step 2: Vercel 배포** — 환경 변수 6개 등록, `GEMINI_MODEL`은 시연용 Flash 모델 이름. `npx vercel --prod` 또는 Git 연동. 배포 URL에서 방 생성이 되는지 확인.
- [ ] **Step 3: 누출 점검** — 배포본에서 B 토큰으로 `GET /api/rooms/{id}` 응답을 A가 입장을 제출한 뒤, 승인한 뒤, 전달된 뒤 각각 저장해 A 원문 단어(`맨날`, `이기적`)가 없는지 `grep`으로 확인. 원문 공개 동의 후에는 나와야 함.
- [ ] **Step 4: 예비 경로 점검** — `GEMINI_API_KEY`를 잘못된 값으로 바꾼 미리보기 배포에서 시연 대본 전체가 끝까지 진행되는지 확인 후 원래 키로 되돌림.
- [ ] **Step 5: 폰 두 대 리허설** — 실제 폰 두 대(서로 다른 네트워크 하나 포함)로 스펙 8장 시나리오를 2분 안에 2회. 걸린 시간과 막힌 곳을 `docs/deploy.md`에 기록.
- [ ] **Step 6: 커밋** — `git add -A && git commit -m "docs: 배포 방법과 시연 리허설 체크리스트"`
