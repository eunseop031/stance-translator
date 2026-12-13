# 직접 써 본 피드백 반영 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기다림을 보이게 하고 서버 지연을 줄이며, 프로필 건너뛰기, 상대를 기다리지 않는 글쓰기, 문장 단위 질문과 질문 번역을 넣고, "내 뜻을 살려줘"와 "원문 보기"를 없앤다.

**Architecture:** 상태 변화는 지금처럼 `src/domain/transitions.ts`의 순수 함수로만 일어나고, `src/server/room-service.ts`가 AI 호출과 저장을 조율한다. 새로 `Deps.defer(task)`를 두어 알림, 만료 정리, "상대 프로필을 기다리던 원문 번역"을 응답 뒤로 미룬다(배포는 Next `after()`, 테스트는 모았다가 `flush()`). `profiling`·`revealed` 단계를 없애고, DB에 남은 옛 방은 저장소에서 읽을 때 `upgradeRoom`으로 새 모양으로 바꾼다.

**Tech Stack:** Next.js 16.5 (App Router, `after` from `next/server`), TypeScript, Tailwind 4, zod 4, Vitest + Testing Library, Supabase, Vercel.

**Spec:** `docs/superpowers/specs/2026-12-13-feedback-round-design.md`

## Global Constraints

- 작업 브랜치: `feat/feedback-round` (`feat/visual-style`에서 땄다). 이미 체크아웃되어 있다.
- 날카로운 원문(입장, 보충 설명, 원래 질문)은 상대에게 가는 어떤 `RoomView`에도 들어가지 않는다. 내 원래 질문은 내 화면에도 보여 주지 않는다.
- 번역되지 않은 질문은 상대에게 가지 않는다. 상대 화면과 내 화면의 질문은 늘 번역된 질문(`translatedQuestion`)이다. `drafting` 상태 질문은 상대 화면에 나오지 않는다.
- DB 스키마는 바꾸지 않는다(방은 jsonb 한 줄). 옛 방은 읽을 때만 바꾼다.
- 번역문 스트리밍은 하지 않는다. "다시 번역" 버튼은 남긴다. 디자인 토큰·부품 규칙(DESIGN.md)은 바꾸지 않는다.
- 거부 횟수는 입장·보충 설명·질문을 합쳐 사람별로 센다. 3번째 거부에 방은 `closed`.
- 질문을 고르는 단위는 문장 하나. 구절(문장) 길이 제한은 1000자, 질문은 200자.
- 건너뛴 사람에게 가는 번역 프롬프트에는 `받는 사람의 프로필: 없음`을 적고, 그 번역의 `profileBasis`는 늘 null이다.
- 고정 문구(정확히 이대로, `src/lib/copy.ts`의 `COPY`에 둔다):
  - 진행 안내: 0ms `글을 읽고 있어요`, 1500ms `상대에게 잘 들리는 표현을 고르고 있어요`, 3500ms `바뀐 부분을 정리하고 있어요`, 8000ms `조금만 더 기다려 주세요`
  - 버튼 진행 문구: `방을 만들고 있어요…`, `들어가고 있어요…`
  - 프로필: `건너뛰기`
  - 상대 프로필 대기: `상대가 프로필을 마치면 번역해서 보여 드릴게요`
  - 백그라운드 번역 실패: `번역하지 못했어요`, 버튼 `다시 시도`
  - 질문: 버튼 `번역해 보기`, 확인 화면 제목 `상대에게는 이렇게 전해져요`, 버튼 `보내기` / `고쳐 쓰기`, 안내는 기존 `talkMoreNotice`
- `vercel.json`의 `regions`는 `["hnd1"]` (Supabase `ap-northeast-1` 도쿄).

## Review Focus

1. **상대 프로필 저장과 내 원문 제출이 거의 동시에 일어남**: 내가 원문을 낼 때 읽은 방에는 상대 프로필이 없었는데 저장 직전에 상대가 프로필을 냈다면, 내 원문은 `pendingOriginal`로 저장된 채 아무도 번역을 시작하지 않을 수 있다. 기대: 그래도 번역되어 거울로 간다. → Task 8 `pending saved after partner decided still gets translated`.
2. **응답 뒤 번역이 AI 오류로 실패**: 글쓴이 화면이 영원히 "기다리는 중"에 머물면 안 된다. 기대: `번역하지 못했어요`와 `다시 시도`가 보이고, 다시 시도하면 같은 원문으로 번역된다. → Task 8 `deferred translation failure marks pending failed and retry translates`, Task 9 `failed pending shows retry with same original`.
3. **문장 나누기가 만든 구절을 서버가 거절함**(앞뒤 공백, 줄바꿈, 따옴표, 소수점, 1000자에 가까운 긴 문장): 화면에서 고른 문장은 언제나 받은 번역문의 부분 문자열이어야 하고 서버가 받아야 한다. → Task 1 `every sentence is a trimmed substring`, Task 11 `draftClarification accepts a 1000-char sentence and rejects 1001`.
4. **배포 DB에 남은 옛 방**(`profiling`·`revealed` 단계, `revealConsent`, `translatedQuestion` 없는 질문): 열었을 때 500이 나면 안 된다. 기대: `revealed`는 `delivered`처럼, `profiling`은 `writing`처럼 보인다. → Task 4·7·11의 `upgradeRoom` 테스트.
5. **질문 확인 단계의 연타와 순서 어긋남**(보내기 두 번, 고쳐 쓰기 뒤 보내기, 초안이 있는데 또 번역해 보기): 상태가 깨지지 않고 409로 끝난다. → Task 11 `send and discard require drafting; draft twice is rejected`.

---

## 파일 구조

새로 만드는 파일:
- `src/lib/sentences.ts` — `splitSentences` (받은 번역문을 문장으로 나눔)
- `src/components/ProgressNote.tsx` — AI 대기 진행 안내
- `src/components/PendingTranslation.tsx` — `waiting_translation` 화면(대기/실패+다시 시도)
- `src/domain/legacy.ts` — `upgradeRoom` (옛 방 jsonb를 새 `Room`으로)
- `vercel.json` — 함수 리전
- 테스트: `tests/lib/sentences.test.ts`, `tests/components/ProgressNote.test.tsx`, `tests/components/PendingTranslation.test.tsx`, `tests/components/ProfileForm.test.tsx`, `tests/domain/legacy.test.ts`, `tests/domain/transitions.question.test.ts`

지우는 파일: `src/components/RevealPanel.tsx`

나머지는 기존 파일 수정이다(각 Task의 Files 참고).

## 최종 타입 (모든 Task가 이 이름을 쓴다)

```ts
// src/domain/types.ts
export type ProfileState = Profile | 'skipped' | null;           // null = 아직
export interface Draft { original: string; translation: Translation; approved: boolean }
export type ClarificationStatus = 'drafting' | 'awaiting_sender' | 'reviewing' | 'delivered' | 'declined';
export interface Clarification {
  phrase: string; question: string;          // question = 원래 질문(어떤 화면에도 안 나감)
  translatedQuestion: string;                // 화면과 보충 설명 프롬프트에 쓰는 질문
  status: ClarificationStatus; supplement: Draft | null;
}
export interface Participant {
  token: string;
  profile: ProfileState;
  stance: Draft | null;
  pendingOriginal: string | null;            // 상대 프로필을 기다리는 원문
  pendingFailed: boolean;                    // 응답 뒤 번역이 AI 오류로 실패함
  blockedCount: number;
  blocked: boolean;                          // 입장·보충 설명이 거부됨
  questionBlocked: boolean;                  // 질문이 거부됨
  clarification: Clarification | null;
}
export type Phase = 'created' | 'writing' | 'delivered' | 'closed';
```

이 모양에 이르는 순서: Task 3이 `Draft.keepPhrases`를, Task 4가 `revealConsent`와 `'revealed'`를, Task 7이 `'profiling'`을 지우고 `ProfileState`·`pendingOriginal`·`pendingFailed`를, Task 11이 `'drafting'`·`translatedQuestion`·`questionBlocked`를 더한다.

---

### Task 1: 문장 나누기

**Files:**
- Create: `src/lib/sentences.ts`
- Test: `tests/lib/sentences.test.ts`

**Interfaces:**
- Produces: `splitSentences(text: string): string[]` — 받은 번역문의 문장들. 순서대로, 앞뒤 공백 없음, 빈 문장 없음, 각각 `text`의 부분 문자열.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
import { describe, expect, test } from 'vitest';
import { splitSentences } from '@/lib/sentences';

describe('splitSentences', () => {
  test('splits at sentence-ending punctuation', () => {
    expect(splitSentences('요즘 바빠. 그래서 못 했어? 미안해!')).toEqual(['요즘 바빠.', '그래서 못 했어?', '미안해!']);
  });
  test('ellipsis, CJK full stop and repeated marks end one sentence', () => {
    expect(splitSentences('정말… 힘들었어。왜?! 몰라')).toEqual(['정말…', '힘들었어。', '왜?!', '몰라']);
  });
  test('closing quotes and brackets stay with the sentence', () => {
    expect(splitSentences('그만하자고 했지." 그 말(진심이야.) 기억해')).toEqual(['그만하자고 했지."', '그 말(진심이야.)', '기억해']);
  });
  test('line breaks split and are not part of a sentence', () => {
    expect(splitSentences('첫 줄\n\n  둘째 줄  \n')).toEqual(['첫 줄', '둘째 줄']);
  });
  test('a dot between digits does not split', () => {
    expect(splitSentences('3.5시간 기다렸어. 끝')).toEqual(['3.5시간 기다렸어.', '끝']);
  });
  test('text without punctuation is one sentence; blank text is none', () => {
    expect(splitSentences('그냥 서운했어')).toEqual(['그냥 서운했어']);
    expect(splitSentences('   \n ')).toEqual([]);
  });
  test('every sentence is a trimmed substring', () => {
    const text = ' 가. "나?" 다…\n라(마!) 3.14 바 ';
    for (const s of splitSentences(text)) {
      expect(text.includes(s)).toBe(true);
      expect(s).toBe(s.trim());
      expect(s).not.toBe('');
    }
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/lib/sentences.test.ts` / Expected: FAIL (모듈 없음)

- [ ] **Step 3: `splitSentences` 구현** (`src/lib/sentences.ts`)

한 글자씩 훑는다. 끝 부호(`. ? ! … 。`)를 만나면 이어지는 끝 부호와 닫는 부호(`" ' ” ’ ) ] 」 』`)까지 문장에 넣고 자른다. 단, `.`의 앞뒤가 모두 숫자이면 자르지 않는다. `\n`에서도 자르고 줄바꿈은 버린다. 조각마다 `trim()`하고 빈 조각은 버린다.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/lib/sentences.test.ts` / Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/sentences.ts tests/lib/sentences.test.ts
git commit -m "feat: 받은 번역문을 문장으로 나누는 splitSentences 추가"
```

---

### Task 2: 진행 안내 부품 `ProgressNote`

**Files:**
- Create: `src/components/ProgressNote.tsx`
- Modify: `src/lib/copy.ts` (진행 문구 추가)
- Test: `tests/components/ProgressNote.test.tsx`

**Interfaces:**
- Produces: `ProgressNote(): JSX.Element` — 인자 없음. 마운트된 동안 시간에 따라 문구가 바뀐다. 부모는 AI를 기다리는 동안만 그린다(응답이 오면 언마운트해서 끝낸다).
- Produces: `COPY.progress: readonly { at: number; text: string }[]` (Global Constraints의 네 단계, `at`은 ms).

- [ ] **Step 1: 실패하는 테스트 작성** (jsdom, `vi.useFakeTimers()`, 파일 첫 줄 `// @vitest-environment jsdom` — 기존 컴포넌트 테스트와 같은 방식)

```tsx
test('message advances with elapsed time', () => {
  vi.useFakeTimers();
  render(<ProgressNote />);
  const status = screen.getByRole('status');
  expect(status).toHaveTextContent('글을 읽고 있어요');
  act(() => vi.advanceTimersByTime(1500));
  expect(status).toHaveTextContent('상대에게 잘 들리는 표현을 고르고 있어요');
  act(() => vi.advanceTimersByTime(2000));
  expect(status).toHaveTextContent('바뀐 부분을 정리하고 있어요');
  act(() => vi.advanceTimersByTime(4500));
  expect(status).toHaveTextContent('조금만 더 기다려 주세요');
});

test('unmount clears timers', () => {
  vi.useFakeTimers();
  const { unmount } = render(<ProgressNote />);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

test('bar is hidden for reduced motion', () => {
  render(<ProgressNote />);
  expect(screen.getByTestId('progress-bar').className).toContain('motion-reduce:hidden');
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/components/ProgressNote.test.tsx` / Expected: FAIL

- [ ] **Step 3: 구현**

`COPY.progress`의 각 `at`마다 `setTimeout`으로 단계 번호를 올리고 언마운트 때 모두 지운다. 문구는 `<p role="status">`. 그 아래 얇은 막대(`h-1 rounded-full bg-hairline` 안에 `bg-accent`, `data-testid="progress-bar"`): 마운트 직후 다음 프레임에 너비를 0 → 90%로 바꾸고 `transition-[width] duration-[6000ms] ease-out`로 천천히 찬다. 막대 바깥 상자에 `motion-reduce:hidden`.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/components/ProgressNote.test.tsx` / Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/ProgressNote.tsx src/lib/copy.ts tests/components/ProgressNote.test.tsx
git commit -m "feat: AI를 기다리는 동안 보여 줄 진행 안내 부품 추가"
```

---

### Task 3: "내 뜻을 살려줘" 없애기

**Files:**
- Modify: `src/domain/types.ts` (`Draft.keepPhrases` 삭제), `src/domain/transitions.ts` (`recordStanceResult`·`recordSupplementResult`에서 `keepPhrases` 인자 삭제), `src/domain/view.ts` (`copyDraft`), `src/domain/actions.ts` (`retranslate`는 필드 없음), `src/lib/ai/types.ts` (`TranslateInput.keepPhrases` 삭제), `src/lib/ai/prompts.ts`, `src/server/room-service.ts` (`TranslationJob.keepPhrases`·`keepPhrase` 검사 삭제), `src/components/MirrorReview.tsx`, `src/components/IncomingClarification.tsx`, `src/components/RoomScreen.tsx`, `src/components/ui.ts` (`btnText` 삭제 — 다른 사용처 없음), `src/lib/copy.ts` (`keepMyMeaning` 삭제), `scripts/try-translate.ts`, `DESIGN.md` (`btnText` 항목 삭제)
- Test: `tests/domain/fixtures.ts`, `tests/domain/*.test.ts`, `tests/lib/ai/*.test.ts`, `tests/server/room-service.test.ts`, `tests/server/flow.test.ts`, `tests/components/MirrorReview.test.tsx`, `tests/components/IncomingClarification.test.tsx`

**Interfaces:**
- Produces: `recordStanceResult(room: Room, side: Side, original: string, result: TranslateResult): Room`
- Produces: `recordSupplementResult(room: Room, senderSide: Side, original: string, result: TranslateResult): Room`
- Produces: `Action`의 `{ type: 'retranslate' }`, `MirrorReview`의 `onRetranslate: () => void | Promise<void>`

- [ ] **Step 1: 테스트를 새 모양으로 고치고 새 단언 추가**

픽스처와 테스트의 `keepPhrases`를 모두 지우고 새 시그니처로 부른다. `keepPhrase`를 쓰던 room-service 테스트 3개(`retranslate ... keepPhrase`, `keepPhrase not in original is invalid_input` 등)는 다음 하나로 바꾼다:

```ts
test('retranslate sends previous translation and ignores a legacy keepPhrase field', async () => {
  const { svc, ai } = setup();
  const { roomId, tA } = await writingRoom(svc);
  await svc.act(roomId, tA, { type: 'submitStance', text: '늘 늦어서 서운해' });
  const view = await svc.act(roomId, tA, { type: 'retranslate', keepPhrase: '서운해' });
  expect(ai.calls.translate[1]).toMatchObject({ original: '늘 늦어서 서운해', previousTranslation: '번역문-1' });
  expect(ai.calls.translate[1]).not.toHaveProperty('keepPhrases');
  expect(view.myDraft).toEqual({ original: '늘 늦어서 서운해', translation: { text: '번역문-2', changes: [] }, approved: false });
});
```

`prompts.test.ts`: `'의미의 강도를 유지한다'`를 원칙 목록에서 빼고, 다음을 더한다:

```ts
test('no "keep my meaning" rule remains', () => {
  expect(TRANSLATE_SYSTEM).not.toContain('내 뜻을 살려줘');
  expect(buildTranslatePrompt(base)).not.toContain('내 뜻을 살려줘');
});
```

`MirrorReview.test.tsx`: "내 뜻을 살려줘" 버튼 테스트를 지우고 `expect(screen.queryByText(/내 뜻을 살려줘/)).toBeNull()`와 `다시 번역` 클릭 시 `onRetranslate`가 인자 없이 불리는지(`toHaveBeenCalledWith()`)를 단언한다. "바뀐 부분" 목록과 원문 강조 테스트는 그대로 둔다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run` / Expected: FAIL (타입·단언 불일치)

- [ ] **Step 3: 구현** — Files의 모든 곳에서 `keepPhrase(s)`, `COPY.keepMyMeaning`, `btnText`, 프롬프트의 `"내 뜻을 살려줘"` 원칙 줄과 문단을 지운다. `MirrorReview`의 "바뀐 부분" 목록 항목에는 `changeLine`과 `profileBasis`만 남는다.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit && npm run lint` / Expected: 모두 통과, `grep -rn "keepPhrase\|keepMyMeaning\|btnText" src tests scripts` 결과 없음

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "refactor: '내 뜻을 살려줘' 기능 제거"
```

---

### Task 4: "원문 보기" 없애기와 옛 방 읽기

**Files:**
- Create: `src/domain/legacy.ts`, `tests/domain/legacy.test.ts`
- Delete: `src/components/RevealPanel.tsx`
- Modify: `src/domain/types.ts` (`revealConsent`, `'revealed'` 삭제), `src/domain/transitions.ts` (`consentReveal`, `requestClarification`의 동의 초기화 삭제), `src/domain/actions.ts` (`consentReveal` 삭제), `src/domain/view.ts` (`reveal`·`revealed` 필드, `'revealed'` stage 삭제), `src/server/room-service.ts`, `src/server/store/supabase.ts` (`get`에서 `upgradeRoom`), `src/components/Delivered.tsx`, `src/components/RoomScreen.tsx`, `src/components/StageSteps.tsx`, `src/lib/copy.ts` (`viewOriginal` 삭제)
- Test: `tests/domain/fixtures.ts`, `tests/domain/transitions.delivered.test.ts`, `tests/domain/view.test.ts`, `tests/server/flow.test.ts`, `tests/components/Delivered.test.tsx`, `tests/components/IncomingClarification.test.tsx`

**Interfaces:**
- Produces: `upgradeRoom(raw: unknown): Room` (`src/domain/legacy.ts`) — 저장소에서 읽은 jsonb를 지금의 `Room`으로. 이 Task에서는 `phase: 'revealed'` → `'delivered'`, 참가자의 `revealConsent` 삭제. Task 7·11이 규칙을 더한다. 새 모양의 방은 그대로(값이 같게) 돌려준다.

- [ ] **Step 1: 테스트 작성·수정**

`tests/domain/legacy.test.ts`:

```ts
test('revealed room reads as delivered without consent fields', () => {
  const raw = { ...deliveredRoom(), phase: 'revealed' } as Record<string, unknown>;
  (raw.participants as any).A.revealConsent = true;
  (raw.participants as any).B.revealConsent = true;
  const room = upgradeRoom(structuredClone(raw));
  expect(room.phase).toBe('delivered');
  expect(room.participants.A).not.toHaveProperty('revealConsent');
  expect(viewFor(room, 'A').stage).toBe('delivered');
});
test('current rooms pass through unchanged', () => {
  const room = clarifyingRoom('reviewing');
  expect(upgradeRoom(structuredClone(room))).toEqual(room);
});
```

`view.test.ts`: "after reveal only originals appear"·"revealed exposes partner originals"·`canConsent` 단언과 `revealedRoom`을 지우고, 다음을 더한다:

```ts
test('partner originals never appear in any phase, including after supplement delivered', () => {
  const room = supplementDelivered();
  for (const side of ['A', 'B'] as const) {
    const json = JSON.stringify(viewFor(room, side));
    for (const secret of secretsOf(room, side === 'A' ? 'B' : 'A')) expect(json).not.toContain(secret);
  }
  expect(viewFor(room, 'A')).not.toHaveProperty('reveal');
  expect(viewFor(room, 'A')).not.toHaveProperty('revealed');
});
```

`transitions.delivered.test.ts`의 `consentReveal` 묶음과 "resets both reveal consents"를 지운다. `flow.test.ts`는 보충 설명 승인까지만 하고 끝낸다(이름에서 `→ reveal` 삭제). `Delivered.test.tsx`의 reveal 테스트 3개를 지우고 `expect(screen.queryByRole('button', { name: '원문 보기' })).toBeNull()`을 더한다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run` / Expected: FAIL

- [ ] **Step 3: 구현**

Files의 reveal 관련 코드를 모두 지운다. `upgradeRoom`은 `structuredClone`한 뒤 위 규칙을 적용한다(입력 검증은 하지 않는다 — 우리 서버만 쓴 데이터다). `createSupabaseStore().get`은 `upgradeRoom(data.data)`를 돌려준다. `StageSteps`의 `STEP_OF`에서 `revealed`를 지운다.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit && npm run lint` / Expected: 통과, `grep -rn "reveal\|viewOriginal" src tests` 결과 없음

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "refactor: '원문 보기' 공개 동의 제거, 옛 revealed 방은 delivered로 읽기"
```

---

### Task 5: 서버 지연 줄이기 (`defer`, 리전)

**Files:**
- Create: `vercel.json`
- Modify: `src/server/room-service.ts`, `src/server/deps.ts`, `tests/server/harness.ts`, `docs/deploy.md` (리전 한 줄)
- Test: `tests/server/room-service.test.ts`

**Interfaces:**
- Produces: `Deps.defer: (task: () => Promise<void>) => void` — 응답 뒤에 돌릴 일. 서비스 안에서는 오류를 잡아 `console.error`로 남기는 감싸개 `later(task)`로만 부른다.
- Produces: `setup()`이 `flush: () => Promise<void>`도 돌려준다 — 모아 둔 일을 순서대로 실행하고, 실행 중 새로 쌓인 일까지 비울 때까지 반복한다.

- [ ] **Step 1: 테스트 수정·작성**

harness: `const queue: (() => Promise<void>)[] = []; defer: (t) => { queue.push(t); }`, `flush: async () => { while (queue.length) await queue.shift()!(); }`.

기존 `notify is called after each successful save ...`와 `create also removes expired rooms ...`를 다음으로 바꾼다:

```ts
test('create does not notify and cleans expired rooms only after the response', async () => {
  const { svc, store, clock, notify, flush } = setup();
  const { roomId } = await svc.create(FRIEND);
  clock.now = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000);
  await svc.create(FRIEND);
  expect(await store.get(roomId)).not.toBeNull();
  await flush();
  expect(await store.get(roomId)).toBeNull();
  expect(notify).not.toHaveBeenCalled();

  vi.spyOn(store, 'removeExpired').mockRejectedValue(new Error('db down'));
  await expect(svc.create(FRIEND)).resolves.toMatchObject({ roomId: 'room-3' });
  await expect(flush()).resolves.toBeUndefined();
  expect(consoleError).toHaveBeenCalled();
});

test('notify runs after the response for each successful save; failures are swallowed', async () => {
  const { svc, notify, flush } = setup();
  const { roomId, token: tA } = await svc.create(FRIEND);
  await svc.join(roomId);
  expect(notify).not.toHaveBeenCalled();
  await flush();
  expect(notify).toHaveBeenCalledTimes(1);
  await expectServiceError(svc.act(roomId, tA, { type: 'approve' }), 'invalid_state', 409);
  await flush();
  expect(notify).toHaveBeenCalledTimes(1);
  notify.mockRejectedValue(new Error('realtime down'));
  await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: 'a', hearWell: 'b' });
  await expect(flush()).resolves.toBeUndefined();
  expect(notify).toHaveBeenCalledTimes(2);
  expect(consoleError).toHaveBeenCalled();
});
```

`approve that delivers saves sharedWant and notifies again`은 `await flush()` 뒤에 `notify` 횟수(2)를 센다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/server` / Expected: FAIL

- [ ] **Step 3: 구현**

`create`는 `insert` 뒤 알림을 보내지 않고 `removeExpired`를 `later`로 돌린다. `mutate`는 저장 성공 뒤 `later(() => deps.notify(roomId))`. `deps.ts`는 `defer: (task) => after(task)` (`import { after } from 'next/server'`; 사용법은 `node_modules/next/dist/docs/app/api-reference/functions/after.md`). `vercel.json`:

```json
{ "$schema": "https://openapi.vercel.sh/vercel.json", "regions": ["hnd1"] }
```

`docs/deploy.md`에 "함수 리전은 `vercel.json`에서 hnd1(도쿄)로 고정한다. Supabase가 ap-northeast-1이다" 한 줄을 더한다.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit && npm run build` / Expected: 통과

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "perf: 알림과 만료 정리를 응답 뒤로 미루고 함수 리전을 도쿄로 고정"
```

---

### Task 6: 프로필 없는 번역 프롬프트

**Files:**
- Modify: `src/lib/ai/types.ts` (`recipientProfile: Profile | null`), `src/lib/ai/prompts.ts`, `src/lib/ai/gemini.ts` (`cleanProfileBasis`)
- Test: `tests/lib/ai/prompts.test.ts`, `tests/lib/ai/gemini.test.ts`

**Interfaces:**
- Produces: `TranslateInput.recipientProfile: Profile | null` — null이면 건너뛴 사람에게 가는 번역.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// prompts.test.ts
test('null profile is written as none and no profile block', () => {
  const p = buildTranslatePrompt({ ...base, recipientProfile: null });
  expect(p).toContain('받는 사람의 프로필: 없음');
  expect(p).not.toContain('<<<프로필>>>');
});
test('system prompt explains the no-profile case', () => {
  expect(TRANSLATE_SYSTEM).toContain('프로필이 없으면');
});
// gemini.test.ts — 모델이 근거를 지어내도 버린다
test('profileBasis is always null when recipient has no profile', async () => {
  // 기존 테스트의 가짜 generate로 profile_basis_or_null: '아무 근거'를 돌려주게 한다
  const r = await ai.translate({ ...input, recipientProfile: null });
  expect(r.safety === 'ok' && r.translation.changes.every((c) => c.profileBasis === null)).toBe(true);
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/lib/ai` / Expected: FAIL

- [ ] **Step 3: 구현**

`buildTranslatePrompt`: 프로필이 null이면 `받는 사람의 프로필: 없음` 한 줄만 쓴다. `TRANSLATE_SYSTEM` "번역 방법"에 "받는 사람의 프로필이 없으면 관계와 위계만 보고 번역하고, profile_basis_or_null은 모두 null로 둔다." 한 줄을 더한다. `cleanProfileBasis(basis, profile: Profile | null)`은 profile이 null이면 null.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run tests/lib/ai && npx tsc --noEmit` / Expected: 통과 (`room-service.ts`는 아직 `Profile`만 넘기므로 타입 오류 없음)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: 프로필을 건너뛴 사람에게 가는 번역 프롬프트"
```

---

### Task 7: 도메인 — 프로필 건너뛰기, 단계 합치기, 기다리는 원문

**Files:**
- Modify: `src/domain/types.ts`, `src/domain/transitions.ts`, `src/domain/view.ts`, `src/domain/legacy.ts`
- Test: `tests/domain/fixtures.ts`, `tests/domain/transitions.setup.test.ts`, `tests/domain/transitions.writing.test.ts`, `tests/domain/view.test.ts`, `tests/domain/legacy.test.ts`

**Interfaces:**
- Consumes: Task 3의 `recordStanceResult(room, side, original, result)`, Task 4의 `upgradeRoom`
- Produces (transitions.ts):
  - `profileDecided(p: Participant | null): boolean` — 참가자가 있고 `profile !== null`
  - `joinRoom(room, tokenB): Room` — 이제 `phase: 'writing'`
  - `submitProfile(room, side, profile: Profile): Room` / `skipProfile(room, side): Room` — `writing`에서, 내 프로필이 아직일 때만. 단계는 바꾸지 않는다.
  - `savePendingStance(room, side, original): Room` — `writing`, 내 프로필 정해짐, `stance === null`일 때 `pendingOriginal = original`, `pendingFailed = false`. 상대 프로필은 검사하지 않는다(경쟁 상황은 서비스가 처리, Review Focus 1).
  - `markPendingFailed(room, side, original): Room` — `pendingOriginal === original`이어야 한다.
  - `recordPendingResult(room, side, original, result): Room` — `pendingOriginal === original`이어야 하고, 나머지는 `recordStanceResult`와 같다.
  - `recordStanceResult` — 이제 내 프로필이 정해져 있어야 하고, 성공·거부 모두 `pendingOriginal: null, pendingFailed: false`로 만든다.
- Produces (view.ts):
  - `Stage = 'waiting_join' | 'profile' | 'write' | 'waiting_translation' | 'blocked' | 'review' | 'waiting_review' | 'delivered' | 'closed'`
  - `RoomView.pending: { original: string; failed: boolean } | null` — 내 기다리는 원문(내 글이라 보여도 된다). `writing`에서만.

- [ ] **Step 1: 테스트 작성·수정**

fixtures: `emptyParticipant`에 `pendingOriginal: null, pendingFailed: false`를 더하고, `roomInPhase`는 `'created' | 'writing'`만 받는다. 프로필 없이 B가 들어온 방이 필요하면 `roomInPhase('writing', { profiles: false })`.

```ts
// transitions.setup.test.ts
test('join goes straight to writing', () => {
  expect(joinRoom(roomInPhase('created'), 'tb').phase).toBe('writing');
});
test('profile can be submitted or skipped once, without waiting for the partner', () => {
  const r = roomInPhase('writing', { profiles: false });
  const skipped = skipProfile(r, 'A');
  expect(skipped.participants.A.profile).toBe('skipped');
  expect(skipped.phase).toBe('writing');
  expect(() => skipProfile(skipped, 'A')).toThrow(expect.objectContaining({ code: 'invalid_state' }));
  expect(() => submitProfile(skipped, 'A', { hurtBy: 'x', hearWell: 'y' })).toThrow(expect.objectContaining({ code: 'invalid_state' }));
  expect(submitProfile(r, 'B', { hurtBy: 'x', hearWell: 'y' }).participants.B!.profile).toEqual({ hurtBy: 'x', hearWell: 'y' });
});

// transitions.writing.test.ts
test('pending stance is saved, failed, then translated', () => {
  const r = skipProfile(roomInPhase('writing', { profiles: false }), 'A');
  const p = savePendingStance(r, 'A', '원문');
  expect(p.participants.A).toMatchObject({ pendingOriginal: '원문', pendingFailed: false, stance: null });
  const f = markPendingFailed(p, 'A', '원문');
  expect(f.participants.A.pendingFailed).toBe(true);
  const done = recordPendingResult(f, 'A', '원문', OK);
  expect(done.participants.A).toMatchObject({ pendingOriginal: null, pendingFailed: false, stance: { original: '원문' } });
  expect(() => recordPendingResult(done, 'A', '원문', OK)).toThrow(invalidState);
});
test('blocked pending result counts and clears pending', () => {
  const p = savePendingStance(skipProfile(roomInPhase('writing', { profiles: false }), 'A'), 'A', '원문');
  const b = recordPendingResult(p, 'A', '원문', BLOCKED);
  expect(b.participants.A).toMatchObject({ pendingOriginal: null, blocked: true, blockedCount: 1 });
});
test('writing requires my own profile decision first', () => {
  const r = roomInPhase('writing', { profiles: false });
  expect(() => savePendingStance(r, 'A', '원문')).toThrow(invalidState);
  expect(() => recordStanceResult(r, 'A', '원문', OK)).toThrow(invalidState);
});

// view.test.ts
test('stages: profile → write → waiting_translation, partner stage follows', () => {
  const r = roomInPhase('writing', { profiles: false });
  expect(viewFor(r, 'A').stage).toBe('profile');
  expect(viewFor(r, 'B').partnerStage).toBe('profile');
  const s = skipProfile(r, 'A');
  expect(viewFor(s, 'A').stage).toBe('write');
  expect(viewFor(s, 'B').partnerStage).toBe('writing');
  const p = savePendingStance(s, 'A', '비밀 원문');
  expect(viewFor(p, 'A')).toMatchObject({ stage: 'waiting_translation', pending: { original: '비밀 원문', failed: false } });
  expect(viewFor(p, 'B').pending).toBeNull();
  expect(JSON.stringify(viewFor(p, 'B'))).not.toContain('비밀 원문');
});

// legacy.test.ts
test('profiling room reads as writing with pending defaults', () => {
  const raw: any = structuredClone(roomInPhase('writing', { profiles: false }));
  raw.phase = 'profiling';
  delete raw.participants.A.pendingOriginal;
  delete raw.participants.A.pendingFailed;
  const room = upgradeRoom(raw);
  expect(room.phase).toBe('writing');
  expect(room.participants.A).toMatchObject({ pendingOriginal: null, pendingFailed: false });
});
```

기존 `waiting_profile` 단언과 `roomInPhase('profiling')` 사용처는 위 모양으로 옮긴다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/domain` / Expected: FAIL

- [ ] **Step 3: 구현**

`stageOf` (`writing`): 내 프로필 null → `profile`; `blocked` → `blocked`; `stance === null` → `pendingOriginal ? 'waiting_translation' : 'write'`; 그 밖은 지금처럼 `review`/`waiting_review`. `partnerStageOf` (`writing`): 상대 프로필 null → `profile`; 승인했으면 `done`; 그 밖 `writing`. `upgradeRoom`: `'profiling'` → `'writing'`, 참가자에 `pendingOriginal ?? null`, `pendingFailed ?? false`.

컴파일을 유지하려고 이 Task에서 다음 세 곳도 최소로 고친다(제대로 된 화면은 Task 9): `room-service.ts`의 `recipientProfile: recipient.profile === 'skipped' ? null : recipient.profile` (`profile === null`이면 지금처럼 `invalid_state`), `StageSteps`의 `STEP_OF`에서 `waiting_profile`을 지우고 `waiting_translation: 2`를 더함, `RoomScreen`의 `waiting_profile` 분기 삭제.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit` / Expected: 모두 통과

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: 프로필 건너뛰기와 상대 프로필을 기다리는 원문 상태를 도메인에 추가"
```

---

### Task 8: 서비스 — 건너뛰기, 기다리는 원문, 응답 뒤 번역

**Files:**
- Modify: `src/domain/actions.ts`, `src/server/room-service.ts`, `tests/server/harness.ts` (`writingRoom`은 그대로 둘 다 프로필 제출)
- Test: `tests/server/room-service.test.ts`, `tests/server/flow.test.ts`

**Interfaces:**
- Consumes: Task 5의 `later`/`flush`, Task 7의 전이 함수
- Produces: `Action`에 `{ type: 'skipProfile' }`
- Produces (room-service 내부): `translatePending(roomId: string, side: Side): Promise<void>`, `schedulePending(roomId: string, room: Room): void` — 저장된 방에서 `pendingOriginal`이 있고 `!pendingFailed`이며 상대 프로필이 정해진 참가자마다 `later(() => translatePending(roomId, side))`.

동작:
- `submitStance`: 받는 사람 프로필이 정해져 있으면 지금처럼 바로 번역(`recordStanceResult`). 아니면 `savePendingStance`를 저장하고, 저장된 방으로 `schedulePending`을 부른다(그 사이 상대가 프로필을 냈을 수 있다).
- `submitProfile`·`skipProfile`: 저장 뒤 `schedulePending(after)`.
- `translatePending`: 최신 방을 읽어 조건(위와 같음)이 아니면 아무것도 하지 않는다. AI 호출 → `recordPendingResult` 저장. `AiUnavailableError`면 `markPendingFailed` 저장. 다른 오류(`DomainError` 포함)는 `later`가 로그로 남긴다.
- 다시 시도는 같은 원문의 `submitStance` — 이때는 상대 프로필이 정해져 있으므로 바로 번역 경로로 가고, `recordStanceResult`가 pending을 지운다.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
describe('상대 프로필을 기다리지 않고 쓰기', () => {
  async function joined(svc: Svc) {
    const { roomId, token: tA } = await svc.create(FRIEND);
    const { token: tB } = await svc.join(roomId);
    return { roomId, tA, tB };
  }

  test('stance before partner profile waits, then translates after partner profile', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    expect((await svc.view(roomId, tA)).stage).toBe('profile');
    await svc.act(roomId, tA, { type: 'submitProfile', hurtBy: 'a', hearWell: 'b' });
    const waiting = await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    expect(waiting.stage).toBe('waiting_translation');
    expect(ai.calls.translate).toHaveLength(0);

    await svc.act(roomId, tB, { type: 'submitProfile', hurtBy: 'B상처', hearWell: 'B잘들림' });
    expect((await svc.view(roomId, tA)).stage).toBe('waiting_translation');
    await flush();
    expect(ai.calls.translate[0]).toMatchObject({ original: 'A 원문', recipientProfile: { hurtBy: 'B상처', hearWell: 'B잘들림' } });
    expect((await svc.view(roomId, tA)).stage).toBe('review');
  });

  test('skipped partner gets a translation without profile', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'skipProfile' });
    const v = await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    expect(v.stage).toBe('review');
    expect(ai.calls.translate[0].recipientProfile).toBeNull();
    await flush();
  });

  test('pending saved after partner decided still gets translated', async () => {
    const { svc, store, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    const stale = await store.get(roomId);          // B 프로필 전 방
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    vi.spyOn(store, 'get').mockResolvedValueOnce(stale);  // act의 첫 읽기만 옛 방
    expect((await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' })).stage).toBe('waiting_translation');
    await flush();
    expect(ai.calls.translate).toHaveLength(1);
    expect((await svc.view(roomId, tA)).stage).toBe('review');
  });

  test('deferred translation failure marks pending failed and retry translates', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    ai.translateImpl = async () => { throw new AiUnavailableError(); };
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    expect((await svc.view(roomId, tA)).pending).toEqual({ original: 'A 원문', failed: true });
    ai.translateImpl = async () => ({ safety: 'ok', translation: { text: '번역', changes: [] } });
    const v = await svc.act(roomId, tA, { type: 'submitStance', text: 'A 원문' });
    expect(v).toMatchObject({ stage: 'review', pending: null });
  });

  test('blocked deferred translation counts toward closing', async () => {
    const { svc, ai, flush } = setup();
    const { roomId, tA, tB } = await joined(svc);
    await svc.act(roomId, tA, { type: 'skipProfile' });
    await svc.act(roomId, tA, { type: 'submitStance', text: '위협' });
    ai.translateImpl = async () => ({ safety: 'blocked', category: 'threat' });
    await svc.act(roomId, tB, { type: 'skipProfile' });
    await flush();
    expect(await svc.view(roomId, tA)).toMatchObject({ stage: 'blocked', rewritesLeft: 2 });
  });
});
```

`flow.test.ts`: `['profile', 'profile']` 다음 A가 프로필을 내면 `['write', 'profile']`이 되도록 고친다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/server` / Expected: FAIL

- [ ] **Step 3: 구현** — 위 "동작"대로. `actionSchema`에 `z.object({ type: z.literal('skipProfile') })`.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit` / Expected: 서버·도메인 통과 (컴포넌트 타입 오류는 Task 9)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: 상대 프로필 전에 쓴 원문을 응답 뒤에 번역"
```

---

### Task 9: 화면 — 건너뛰기, 기다리는 원문, 진행 안내

**Files:**
- Create: `src/components/PendingTranslation.tsx`, `tests/components/PendingTranslation.test.tsx`, `tests/components/ProfileForm.test.tsx`
- Modify: `src/components/ProfileForm.tsx`, `src/components/RoomScreen.tsx`, `src/components/StageSteps.tsx`, `src/components/TextForm.tsx`, `src/components/MirrorReview.tsx`, `src/components/CreateRoomForm.tsx`, `src/lib/copy.ts`
- Test: `tests/components/RoomScreen.test.tsx`, `tests/components/CreateRoomForm.test.tsx`, `tests/components/MirrorReview.test.tsx`

**Interfaces:**
- Consumes: Task 2 `ProgressNote`, Task 7 `RoomView.pending`·`Stage`
- Produces: `ProfileForm` props `{ onSubmit: (p: Profile) => Promise<void>; onSkip: () => Promise<void>; demoProfile?: Profile }`
- Produces: `PendingTranslation({ pending, onRetry }: { pending: { original: string; failed: boolean }; onRetry: (original: string) => Promise<void> })`
- Produces: `COPY.skipProfile`, `COPY.waitingTranslation`, `COPY.translationFailed`, `COPY.retry`, `COPY.creatingRoom`, `COPY.joiningRoom` (문구는 Global Constraints)

- [ ] **Step 1: 실패하는 테스트 작성**

```tsx
test('skip calls onSkip', async () => {
  const onSkip = vi.fn(async () => {});
  render(<ProfileForm onSubmit={vi.fn()} onSkip={onSkip} />);
  fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }));
  await waitFor(() => expect(onSkip).toHaveBeenCalled());
});

test('waiting pending shows notice without retry', () => {
  render(<PendingTranslation pending={{ original: '원문', failed: false }} onRetry={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('상대가 프로필을 마치면 번역해서 보여 드릴게요');
  expect(screen.queryByRole('button')).toBeNull();
});

test('failed pending shows retry with same original', async () => {
  const onRetry = vi.fn(async () => {});
  render(<PendingTranslation pending={{ original: '원문', failed: true }} onRetry={onRetry} />);
  expect(screen.getByText('번역하지 못했어요')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await waitFor(() => expect(onRetry).toHaveBeenCalledWith('원문'));
});

test('TextForm shows progress while translating', async () => {
  let resolve!: () => void;
  render(<TextForm label="글" maxLength={10} onSubmit={() => new Promise<void>((r) => (resolve = r))} />);
  fireEvent.change(screen.getByLabelText('글'), { target: { value: '안녕' } });
  fireEvent.click(screen.getByRole('button', { name: '번역하기' }));
  expect(await screen.findByText('글을 읽고 있어요')).toBeInTheDocument();
  await act(async () => resolve());
  expect(screen.queryByText('글을 읽고 있어요')).toBeNull();
});

test('create button says it is creating while busy', async () => {
  // 기존 CreateRoomForm 테스트의 createRoom 모킹을 끝나지 않는 Promise로
  fireEvent.click(screen.getByRole('button', { name: '방 만들기' }));
  expect(await screen.findByRole('button', { name: '방을 만들고 있어요…' })).toBeDisabled();
});
```

`MirrorReview.test.tsx`: 다시 번역 중에 `글을 읽고 있어요`가 보이는지. `RoomScreen.test.tsx`: 입장 버튼이 누르는 동안 `들어가고 있어요…`.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/components` / Expected: FAIL

- [ ] **Step 3: 구현**

- `ProfileForm`: 제출 버튼 아래 `btnSub` `건너뛰기` (busy 동안 비활성, 오류는 같은 자리에).
- `PendingTranslation`: 실패 아니면 `WaitingState`(`COPY.waitingTranslation`), 실패면 `COPY.translationFailed` 문단과 `btn` `다시 시도`(누르는 동안 `ProgressNote`, 오류는 `errorMessage`).
- `RoomScreen`: `profile`에 `onSkip={() => run({ type: 'skipProfile' })}`, `waiting_translation` → `<PendingTranslation pending={view.pending!} onRetry={(text) => run({ type: 'submitStance', text })} />`, `waiting_profile` 분기 삭제(`waiting_review`만 `PartnerWaiting`), 입장 버튼 문구.
- `TextForm`: busy 동안 버튼 아래 `<ProgressNote />` (버튼 문구는 `번역하기` 그대로 두고 비활성).
- `MirrorReview`: `pending === 'retranslate'`일 때 `<ProgressNote />`.
- `CreateRoomForm`: busy면 버튼 문구 `COPY.creatingRoom`.
- `StageSteps`: `STEP_OF`에 `waiting_translation: 2`, `waiting_profile` 삭제.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit && npm run lint` / Expected: 모두 통과

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: 프로필 건너뛰기, 번역 대기 화면, 진행 안내를 화면에 연결"
```

---

### Task 10: 질문 번역 프롬프트와 시연 대본

**Files:**
- Modify: `src/lib/ai/types.ts` (`questionAbout`), `src/lib/ai/prompts.ts`, `src/lib/ai/demo-script.ts`, `src/server/room-service.ts` (기존 호출에 `questionAbout: null`), `scripts/try-translate.ts`
- Test: `tests/lib/ai/prompts.test.ts`, `tests/lib/ai/fallback.test.ts`

**Interfaces:**
- Produces: `TranslateInput.questionAbout: string | null` — 질문 번역일 때 짚은 문장(받는 사람이 쓴 번역문 속 문장).
- Produces: `DEMO_SCRIPT.B.clarification.phrase`는 A 번역문의 문장 하나 전체: `'요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.'`. `DEMO_RESPONSES.translations`에 `normalizeKey(DEMO_SCRIPT.B.clarification.question)` 키로 번역된 질문(`changes: []`)을 더한다(예: `'어떤 때 그렇게 느꼈는지 알려줄 수 있어?'`).

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('question translation names the picked sentence and says it is a question', () => {
  const p = buildTranslatePrompt({ ...base, original: '이게 무슨 말이야?', questionAbout: '서운했어.' });
  expect(p).toContain('이 글은 받는 사람의 글 중 짚은 문장에 대한 질문이다');
  expect(p).toContain('<<<짚은 문장>>>\n서운했어.\n<<<끝>>>');
});
test('system prompt keeps a question a question', () => {
  expect(TRANSLATE_SYSTEM).toContain('질문을 번역할 때');
});
// fallback.test.ts
test('demo question has a stored translation', async () => {
  const ai = withDemoFallback(down);
  const r = await ai.translate({ ...input, original: DEMO_SCRIPT.B.clarification.question, questionAbout: DEMO_SCRIPT.B.clarification.phrase });
  expect(r.safety).toBe('ok');
});
test('demo phrase is a sentence of the demo translation', () => {
  expect(splitSentences(DEMO_RESPONSES.translations[normalizeKey(DEMO_SCRIPT.A.stance)].text)).toContain(DEMO_SCRIPT.B.clarification.phrase);
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/lib` / Expected: FAIL

- [ ] **Step 3: 구현**

`buildTranslatePrompt`: `questionAbout`이 있으면 원문 앞에 `이 글은 받는 사람의 글 중 짚은 문장에 대한 질문이다`, `wrap('짚은 문장', questionAbout)`. `TRANSLATE_SYSTEM` "번역 방법"에 "질문을 번역할 때는 질문의 형태와 묻는 내용을 지키고, 답이나 짐작을 더하지 않는다." 한 줄.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit` / Expected: 통과

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: 질문 번역 프롬프트와 시연용 질문 번역"
```

---

### Task 11: 질문 초안·보내기·고쳐 쓰기 (도메인과 서비스)

도메인 전이와 행동 스키마가 컴파일로 묶여 있어 한 Task로 한다(옛 `requestClarification`을 지우면 서비스와 행동이 함께 바뀌어야 한다).

**Files:**
- Create: `tests/domain/transitions.question.test.ts`
- Modify: `src/domain/types.ts`, `src/domain/transitions.ts`, `src/domain/view.ts`, `src/domain/legacy.ts`, `src/domain/actions.ts`, `src/server/room-service.ts`, `tests/server/harness.ts`
- Test: `tests/domain/fixtures.ts` (`clarifyingRoom`에 `translatedQuestion: '번역된 질문'`, 참가자에 `questionBlocked: false`), `tests/domain/transitions.delivered.test.ts`, `tests/domain/view.test.ts`, `tests/domain/legacy.test.ts`, `tests/server/room-service.test.ts`, `tests/server/flow.test.ts`

**Interfaces:**
- Consumes: Task 10 `questionAbout`
- Produces (transitions.ts; `side` = 질문하는 사람 = 번역을 받은 사람):
  - `recordQuestionResult(room, side, phrase, question, result): Room` — `delivered`, 내 `clarification === null`, `phrase`가 상대 번역문에 들어 있음, 질문이 비지 않음. ok → `clarification = { phrase, question, translatedQuestion: result.translation.text, status: 'drafting', supplement: null }`, `questionBlocked: false`. blocked → 거부 횟수 +1, `questionBlocked: true`, 3회면 `closed`.
  - `sendClarification(room, side): Room` — `drafting` → `awaiting_sender`. 그 밖은 `invalid_state`.
  - `discardClarification(room, side): Room` — `drafting`이면 `clarification = null`. 그 밖은 `invalid_state`.
  - `requestClarification` 삭제. `applyBlocked(room, side, me, flag: 'blocked' | 'questionBlocked')`로 일반화.
  - `recordSupplementResult`·`declineClarification`은 `awaiting_sender`·`reviewing`만 보므로 `drafting`을 자연히 거절한다(테스트로 확인).
- Produces (view.ts):
  - `RoomView.myRequest.question`과 `RoomView.incoming.question`은 `translatedQuestion`. `myRequest.status`에 `'drafting'`이 올 수 있다.
  - 상대의 `drafting` 질문은 `incoming: null`.
  - `RoomView.questionBlocked: boolean` (`delivered`에서 내 값, 그 밖 false)
- Produces: `Action`에
  - `{ type: 'draftClarification'; phrase: string; question: string }` — `phrase: text(1000)`, `question: text(200)`
  - `{ type: 'sendClarification' }`, `{ type: 'discardClarification' }`
  - `requestClarification` 삭제
- Produces: harness `askAndSend(svc, roomId, token, phrase, question)` — 초안을 만들고 보낸다(기존 `requestClarification` 사용처를 대신한다).

서비스 동작: `draftClarification`은 `recordQuestionResult`를 자리표시 결과로 먼저 검사한 뒤 AI를 부른다. 입력은 `{ original: question, recipientProfile: 원래 글쓴이(otherSide(side))의 프롬프트용 프로필, relationship, hierarchy: toPromptHierarchy(room.hierarchy, side), previousTranslation: null, clarification: null, questionAbout: phrase }`. 보충 설명 번역의 `clarification`은 `{ phrase: c.phrase, question: c.translatedQuestion }`.

- [ ] **Step 1: 실패하는 도메인 테스트 작성**

```ts
const OKQ: TranslateResult = { safety: 'ok', translation: { text: '번역된 질문', changes: [] } };

test('draft stores both questions as drafting', () => {
  const r = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', '이게 뭔 소리야', OKQ);
  expect(r.participants.B!.clarification).toEqual({
    phrase: '번역:A의 글', question: '이게 뭔 소리야', translatedQuestion: '번역된 질문', status: 'drafting', supplement: null,
  });
});
test('phrase must be in the partner translation', () => {
  expect(() => recordQuestionResult(deliveredRoom(), 'B', '없는 문장', 'q', OKQ)).toThrow(expect.objectContaining({ code: 'invalid_input' }));
});
test('send and discard require drafting; draft twice is rejected', () => {
  const d = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', 'q', OKQ);
  expect(() => recordQuestionResult(d, 'B', '번역:A의 글', 'q', OKQ)).toThrow(invalidState);
  const sent = sendClarification(d, 'B');
  expect(sent.participants.B!.clarification!.status).toBe('awaiting_sender');
  expect(() => sendClarification(sent, 'B')).toThrow(invalidState);
  expect(() => discardClarification(sent, 'B')).toThrow(invalidState);
  expect(discardClarification(d, 'B').participants.B!.clarification).toBeNull();
  expect(() => sendClarification(deliveredRoom(), 'B')).toThrow(invalidState);
});
test('partner cannot answer or decline a drafting question', () => {
  const d = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', 'q', OKQ);
  expect(() => declineClarification(d, 'A')).toThrow(invalidState);
  expect(() => recordSupplementResult(d, 'A', '보충', OK)).toThrow(invalidState);
});
test('blocked question counts, flags questionBlocked, third closes', () => {
  let r = deliveredRoom();
  r.participants.B!.blockedCount = 2;
  r = recordQuestionResult(r, 'B', '번역:A의 글', '위협', BLOCKED);
  expect(r.phase).toBe('closed');
  const once = recordQuestionResult(deliveredRoom(), 'B', '번역:A의 글', '위협', BLOCKED);
  expect(once.participants.B).toMatchObject({ questionBlocked: true, blockedCount: 1, clarification: null, blocked: false });
  const ok = recordQuestionResult(once, 'B', '번역:A의 글', 'q', OKQ);
  expect(ok.participants.B!.questionBlocked).toBe(false);
});

// view.test.ts
test('drafting question is hidden from the partner; original question is shown to nobody', () => {
  const d = recordQuestionResult(delivered(), 'B', '번역문(5)', '원래 날선 질문', OKQ);
  expect(viewFor(d, 'A').incoming).toBeNull();
  expect(viewFor(d, 'B').myRequest).toEqual({ phrase: '번역문(5)', question: '번역된 질문', status: 'drafting', supplementText: null });
  const sent = sendClarification(d, 'B');
  expect(viewFor(sent, 'A').incoming?.question).toBe('번역된 질문');
  for (const side of ['A', 'B'] as const) {
    expect(JSON.stringify(viewFor(d, side))).not.toContain('원래 날선 질문');
    expect(JSON.stringify(viewFor(sent, side))).not.toContain('원래 날선 질문');
  }
});

// legacy.test.ts
test('old clarification without translatedQuestion uses the question it already showed', () => {
  const raw: any = structuredClone(clarifyingRoom('awaiting_sender'));
  delete raw.participants.B.clarification.translatedQuestion;
  delete raw.participants.B.questionBlocked;
  const room = upgradeRoom(raw);
  expect(room.participants.B!.clarification!.translatedQuestion).toBe('무슨 뜻이에요?');
  expect(room.participants.B!.questionBlocked).toBe(false);
});
```

`transitions.delivered.test.ts`의 `requestClarification` 묶음은 위 테스트로 대체하고 지운다.

- [ ] **Step 2: 실패하는 서비스 테스트 작성**

```ts
test('question is translated for the original writer and sent only after confirm', async () => {
  const { svc, ai } = setup();
  const { roomId, tA, tB } = await deliveredRoom(svc);       // A 번역문 '번역문-1', B 번역문 '번역문-2'
  ai.translateImpl = async () => ({ safety: 'ok', translation: { text: '번역된 질문', changes: [] } });
  const drafted = await svc.act(roomId, tA, { type: 'draftClarification', phrase: '번역문-2', question: '뭔 소리야' });
  expect(ai.calls.translate.at(-1)).toMatchObject({
    original: '뭔 소리야', questionAbout: '번역문-2', clarification: null,
    recipientProfile: { hurtBy: 'B가 상처받는 말', hearWell: 'B가 잘 듣는 말' },
  });
  expect(drafted.myRequest).toMatchObject({ status: 'drafting', question: '번역된 질문' });
  expect((await svc.view(roomId, tB)).incoming).toBeNull();

  const sent = await svc.act(roomId, tA, { type: 'sendClarification' });
  expect(sent.myRequest?.status).toBe('awaiting_sender');
  expect((await svc.view(roomId, tB)).incoming?.question).toBe('번역된 질문');

  ai.translateImpl = async () => ({ safety: 'ok', translation: { text: '보충 번역', changes: [] } });
  await svc.act(roomId, tB, { type: 'submitSupplement', text: '보충 원문' });
  expect(ai.calls.translate.at(-1)?.clarification).toEqual({ phrase: '번역문-2', question: '번역된 질문' });
});

test('discard returns to no request; AI is not called for invalid phrase', async () => {
  const { svc, ai } = setup();
  const { roomId, tA } = await deliveredRoom(svc);
  await svc.act(roomId, tA, { type: 'draftClarification', phrase: '번역문-2', question: 'q' });
  expect((await svc.act(roomId, tA, { type: 'discardClarification' })).myRequest).toBeNull();
  const calls = ai.calls.translate.length;
  await expectServiceError(svc.act(roomId, tA, { type: 'draftClarification', phrase: '없는 문장', question: 'q' }), 'invalid_input', 400);
  expect(ai.calls.translate).toHaveLength(calls);
});

test('blocked question shows questionBlocked and counts', async () => {
  const { svc, ai } = setup();
  const { roomId, tA } = await deliveredRoom(svc);
  ai.translateImpl = async () => ({ safety: 'blocked', category: 'threat' });
  const v = await svc.act(roomId, tA, { type: 'draftClarification', phrase: '번역문-2', question: '위협' });
  expect(v).toMatchObject({ questionBlocked: true, myRequest: null, rewritesLeft: 2, stage: 'delivered' });
});

test('draftClarification accepts a 1000-char sentence and rejects 1001', async () => {
  const { svc, ai } = setup();
  const long = `${'가'.repeat(999)}.`;                         // 1000자
  let n = 0;
  ai.translateImpl = async () => ({ safety: 'ok', translation: { text: ++n === 2 ? `${long}가` : `번역문-${n}`, changes: [] } });
  const { roomId, tA } = await deliveredRoom(svc);           // B의 번역문 = long + '가' (1001자)
  await expectServiceError(svc.act(roomId, tA, { type: 'draftClarification', phrase: `${long}가`, question: 'q' }), 'invalid_input', 400);
  const v = await svc.act(roomId, tA, { type: 'draftClarification', phrase: long, question: 'q' });
  expect(v.myRequest?.status).toBe('drafting');
});
```

`requestClarification`을 쓰던 기존 서비스·flow 테스트는 `askAndSend`로 바꾼다.

- [ ] **Step 3: 실패 확인** — Run: `npx vitest run tests/domain tests/server` / Expected: FAIL

- [ ] **Step 4: 구현** — Interfaces와 서비스 동작대로. `sendClarification`·`discardClarification` 행동은 전이를 그대로 저장한다. `upgradeRoom`: 질문이 있으면 `translatedQuestion ?? question`(옛 방에서 이미 상대에게 보인 그 질문이다), 참가자에 `questionBlocked ?? false`.

- [ ] **Step 5: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit` / Expected: 테스트 모두 통과. `tsc` 오류는 `src/components/Delivered.tsx`가 보내는 `requestClarification` 행동 하나뿐이어야 한다(화면은 Task 12에서 바꾼다)

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: 질문을 번역해 확인받은 뒤 보내는 전이와 행동 추가"
```

---

### Task 12: 화면 — 문장 고르기와 질문 확인

**Files:**
- Modify: `src/components/ClarifyRequest.tsx` (다시 씀), `src/components/Delivered.tsx`, `src/components/BlockedNotice.tsx`, `src/lib/copy.ts`
- Test: `tests/components/ClarifyRequest.test.tsx` (다시 씀), `tests/components/Delivered.test.tsx`, `tests/components/BlockedNotice.test.tsx`

**Interfaces:**
- Consumes: Task 1 `splitSentences`, Task 2 `ProgressNote`, Task 11 `RoomView.myRequest`·`questionBlocked`과 행동 `draftClarification`·`sendClarification`·`discardClarification`
- Produces: `ClarifyRequest` props:
  ```ts
  {
    receivedText: string;
    draft: { phrase: string; question: string } | null;   // myRequest가 drafting일 때(question은 번역본)
    blocked: boolean;                                     // view.questionBlocked
    rewritesLeft: number;
    onDraft: (phrase: string, question: string) => Promise<void>;
    onSend: () => Promise<void>;
    onDiscard: () => Promise<void>;
    demo?: { phrase: string; question: string };
  }
  ```
- Produces: `BlockedNotice`의 `kind`에 `'question'`(제목 `이 질문은 전달하지 않았어요`), `onRewrite`는 선택 — 없으면 입력 폼을 그리지 않는다.
- Produces: `COPY.tryTranslate`, `COPY.deliveredAs`, `COPY.send`, `COPY.rewrite`

화면 규칙:
- 닫힌 상태는 `더 얘기해 봐요` 버튼. `draft`나 `blocked`가 있으면 열린 채로 시작한다.
- 입력 화면: `splitSentences(receivedText)`의 문장마다 `aria-pressed` 버튼(한 번 누르면 그 문장만 골라지고, 같은 문장을 다시 누르면 풀린다). 질문 칸(200자). `번역해 보기`(문장과 질문이 있어야 활성) → `onDraft`, 기다리는 동안 `ProgressNote`. `blocked`면 입력 화면 위에 `BlockedNotice kind="question"`(입력 폼 없이).
- 확인 화면(`draft !== null`): 고른 문장(`markText`), 소제목 `상대에게는 이렇게 전해져요`, 번역된 질문, `COPY.talkMoreNotice`, `보내기`(`btn`) → `onSend`, `고쳐 쓰기`(`btnSub`) → `onDiscard`. 고쳐 쓰기 뒤에는 쓰던 질문과 고른 문장이 입력 화면에 그대로 남는다(같은 컴포넌트가 계속 마운트되어 있으므로 로컬 상태로 충분하다. 새로 고침 뒤에는 비어도 된다).
- `Delivered`: `ClarifyRequest`는 `received && (!myRequest || myRequest.status === 'drafting')`일 때, "내가 물어본 것" 판은 `myRequest && myRequest.status !== 'drafting'`일 때 그린다. 판의 질문은 `myRequest.question`(번역본).

- [ ] **Step 1: 실패하는 테스트 작성**

```tsx
const text = '요즘 바빠. 그래서 못 했어? 미안해!';
const props = () => ({
  receivedText: text, draft: null, blocked: false, rewritesLeft: 3,
  onDraft: vi.fn(async () => {}), onSend: vi.fn(async () => {}), onDiscard: vi.fn(async () => {}),
});

test('picks exactly one sentence and drafts', async () => {
  const p = props();
  render(<ClarifyRequest {...p} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '요즘 바빠.' }));
  fireEvent.click(screen.getByRole('button', { name: '그래서 못 했어?' }));
  expect(screen.getByRole('button', { name: '요즘 바빠.' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: '그래서 못 했어?' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '왜?' } });
  fireEvent.click(screen.getByRole('button', { name: '번역해 보기' }));
  await waitFor(() => expect(p.onDraft).toHaveBeenCalledWith('그래서 못 했어?', '왜?'));
});

test('pressing the picked sentence again clears it', () => {
  render(<ClarifyRequest {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  const s = screen.getByRole('button', { name: '미안해!' });
  fireEvent.click(s); fireEvent.click(s);
  expect(s).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: '번역해 보기' })).toBeDisabled();
});

test('confirm shows the translated question and sends or rewrites', async () => {
  const p = { ...props(), draft: { phrase: '미안해!', question: '번역된 질문' } };
  render(<ClarifyRequest {...p} />);
  expect(screen.getByText('상대에게는 이렇게 전해져요')).toBeInTheDocument();
  expect(screen.getByText('번역된 질문')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '보내기' }));
  await waitFor(() => expect(p.onSend).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: '고쳐 쓰기' }));
  await waitFor(() => expect(p.onDiscard).toHaveBeenCalled());
});

test('rewrite keeps the typed question', async () => {
  const p = props();
  const { rerender } = render(<ClarifyRequest {...p} />);
  fireEvent.click(screen.getByRole('button', { name: '더 얘기해 봐요' }));
  fireEvent.click(screen.getByRole('button', { name: '미안해!' }));
  fireEvent.change(screen.getByLabelText('질문'), { target: { value: '내 질문' } });
  rerender(<ClarifyRequest {...p} draft={{ phrase: '미안해!', question: '번역본' }} />);
  rerender(<ClarifyRequest {...p} draft={null} />);
  expect(screen.getByLabelText('질문')).toHaveValue('내 질문');
});

test('blocked question shows notice and the form again', () => {
  render(<ClarifyRequest {...props()} blocked />);
  expect(screen.getByText('이 질문은 전달하지 않았어요')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '번역해 보기' })).toBeInTheDocument();
});

// Delivered.test.tsx
test('drafting request shows confirm, not the asked panel', () => {
  render(<Delivered view={view({ myRequest: { phrase: '구절', question: '번역된 질문', status: 'drafting', supplementText: null } })} act={act} />);
  expect(screen.getByRole('button', { name: '보내기' })).toBeInTheDocument();
  expect(screen.queryByText('내가 물어본 것')).toBeNull();
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run tests/components` / Expected: FAIL

- [ ] **Step 3: 구현** — 위 화면 규칙대로. `Delivered`는 `onDraft={(phrase, question) => act({ type: 'draftClarification', phrase, question })}`, `onSend={() => act({ type: 'sendClarification' })}`, `onDiscard={() => act({ type: 'discardClarification' })}`를 넘긴다. 시연 `fillDemo`는 `demo.phrase`와 같은 문장을 고르고 질문을 채운다.

- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit && npm run lint` / Expected: 모두 통과

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: 문장 하나를 골라 질문하고 번역본을 확인한 뒤 보내기"
```

---

### Task 13: 문서와 전체 확인

**Files:**
- Modify: `README.md` (흐름 2·5·6번 줄: 프로필은 건너뛸 수 있고 상대를 기다리지 않음, 문장 하나를 골라 질문하면 질문도 번역됨, 원문 공개 문장 삭제), `DESIGN.md` (`StageSteps` 설명, `ProgressNote` 부품 한 항목), `docs/deploy.md` (시연 흐름에서 "원문 보기" 언급이 있으면 삭제)

- [ ] **Step 1: 문서 고치기** — 위 내용. 새 문구는 Global Constraints의 것과 같게 쓴다.

- [ ] **Step 2: 남은 흔적 검사** — Run: `grep -rn "keepPhrase\|keepMyMeaning\|reveal\|viewOriginal\|requestClarification\|waiting_profile\|profiling" src tests scripts README.md DESIGN.md` / Expected: `src/domain/legacy.ts`의 옛 단계 이름(`'profiling'`, `'revealed'`)과 그 테스트 말고는 결과 없음

- [ ] **Step 3: 전체 확인** — Run: `npm test && npx tsc --noEmit && npm run lint && npm run build` / Expected: 모두 통과

- [ ] **Step 4: 직접 써 보기** — `npm run dev`로 두 창(일반 창과 시크릿 창)에서 `?demo=1` 흐름을 끝까지 해 본다: 방 만들기 버튼 문구 → B 입장 → A는 프로필 제출 후 바로 원문 → "상대가 프로필을 마치면…" → B 건너뛰기 → A 거울 → 진행 안내 → 승인 → B가 문장 하나 골라 질문 → 번역본 확인 → 보내기 → A가 번역된 질문을 보고 보충 → B가 보충 받음. 어떤 화면에도 상대의 원문·원래 질문이 없는지 본다.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "docs: 피드백 반영 내용을 README와 DESIGN에 맞춤"
```
