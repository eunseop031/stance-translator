# 배포와 운영

이 문서는 환경 변수, Supabase 설정, 로컬 실행, Vercel 배포, 그리고 실제 서비스로 확인한 결과를 담는다.

- Production: https://stance-translator.vercel.app (Vercel 프로젝트 `stance-translator`)
- 시연: https://stance-translator.vercel.app/?demo=1

## 1. 환경 변수 6개

| 이름 | 어디서 얻나 | 노출 |
| --- | --- | --- |
| `GEMINI_API_KEY` | Google AI Studio > Get API key | 서버 전용 |
| `GEMINI_MODEL` | 개발, 시연, 배포 모두 `gemini-3.5-flash-lite` | 서버 전용 |
| `SUPABASE_URL` | Supabase > Project Settings > API > Project URL | 서버 전용 |
| `SUPABASE_SERVICE_ROLE_KEY` | 같은 화면의 secret 키(`sb_secret_…`, 예전 이름 `service_role`) | 서버 전용. 절대 브라우저에 두지 않는다 |
| `NEXT_PUBLIC_SUPABASE_URL` | `SUPABASE_URL`과 같은 값 | 브라우저에 노출됨 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 같은 화면의 publishable 키(`sb_publishable_…`, 예전 이름 `anon`) | 브라우저에 노출됨(실시간 구독용) |

- 모델: 배포도 Flash-Lite를 쓴다(2026-12-13 변경). 같은 문장 한 번 비교에서 Flash-Lite 1.3초·약 1.5원, 3.8 Flash 3.4초·약 3.2원이었다. 예전에는 Flash-Lite가 바뀐 부분(changes)을 빠뜨리거나 원문을 그대로 돌려준 적이 있으니, 그러면 `gemini-3.8-flash`로 바꾼다. `gemini-2.5-*`는 새 사용자에게 404다.
- 지연: 생각 단계를 LOW로 둔다(`src/lib/ai/gemini.ts`의 `THINKING_CONFIG`). Flash 기본값은 번역 한 번에 8~10초, LOW는 약 3초.
- 요금: 결제를 연결한 키는 Flash 기준 번역 한 번에 10원 안팎이다. 결제가 없는 무료 키는 한도를 넘으면 429가 나고, 시연 대본은 예비 응답으로 넘어간다. 한도는 AI Studio 할당량 화면에서 확인한다.
- `NEXT_PUBLIC_*`는 빌드 때 번들에 들어간다. 값을 바꾸면 다시 배포해야 반영되고, 로컬 dev 서버도 다시 띄워야 한다.

## 2. Supabase 설정

테스트용과 시연용 프로젝트를 따로 둔다. 저장소 계약 테스트가 오래된 행을 지우기 때문이다.

1. supabase.com에서 새 프로젝트를 만든다.
2. SQL Editor에서 `supabase/migrations/0001_rooms.sql` 내용을 붙여 넣고 Run 한다. `rooms` 테이블이 생기고 RLS가 켜진다. 정책은 일부러 만들지 않는다.
3. Realtime broadcast는 별도 설정이 필요 없다. 새 형식 secret 키로 REST broadcast가 202로 받아지는 것을 확인했다. 꺼져 있어도 앱은 4초 폴링으로 동작한다.
4. publishable 키로 `rooms`가 읽히지 않는지 확인한다. 빈 테이블에서는 `[]`가 와도 증명이 안 되므로 service 키로 한 줄 넣고 확인한 뒤 지운다.

```bash
U="$SUPABASE_URL/rest/v1/rooms"
curl -s -X POST "$U" -H "apikey: $SERVICE" -H "content-type: application/json" \
  -d '{"id":"rls-probe","data":{},"created_at":"2026-01-01T00:00:00Z"}'
curl -s "$U?select=id" -H "apikey: $PUBLISHABLE"      # 기대: []
curl -s -X DELETE "$U?id=eq.rls-probe" -H "apikey: $SERVICE"
```

방 데이터가 한 줄이라도 보이면 RLS가 꺼진 것이니 배포하지 않는다.

## 3. 로컬 실행과 테스트

```bash
cp .env.example .env.local   # 6개 값을 채운다
npm install
npm run dev                  # http://localhost:3000
npm test                     # 가짜 AI와 메모리 저장소로 도는 전체 테스트
npx tsx scripts/try-translate.ts "원문"   # 실제 Gemini로 번역 한 번
```

- Supabase 저장소 계약 테스트는 테스트용 프로젝트 값을 따로 넘길 때만 돈다(없으면 skipped).
  `SUPABASE_TEST_URL=https://xxxx.supabase.co SUPABASE_TEST_KEY=<secret 키> npx vitest run tests/server/store/supabase.test.ts`
- 같은 브라우저의 두 탭은 localStorage(참가 토큰)를 공유한다. A와 B를 함께 보려면 한쪽은 시크릿 창이나 다른 브라우저로 연다.
- Windows Git Bash의 curl에서 `-d`로 한글을 보내면 CP949로 깨진다. 본문을 UTF-8 파일로 만들고 `--data-binary @file`로 보낸다.
- Next dev가 `AGENTS.md`를 만들 수 있다. 커밋하지 않는다.

## 4. Vercel 배포

- 함수 리전은 `vercel.json`에서 hnd1(도쿄)로 고정한다. Supabase가 ap-northeast-1이다.
- 프로젝트는 GitHub 저장소와 연결돼 있다. **main에 머지하면 Production, 브랜치에 푸시하면 Preview**가 자동으로 배포된다.
- 환경 변수 6개는 Production과 Preview에 모두 등록돼 있다. 두 키는 Secret 형식이라 대시보드에서도 값이 보이지 않는다. CLI로 바꿀 때는 값을 파일에서 넘긴다.
  ```bash
  printf '%s' "$VALUE" | npx vercel env add NAME -e production,preview --type secret --yes --force
  ```
- Preview는 Vercel 로그인 보호가 걸려 있다. 자동화된 호출은 `npx vercel curl /api/... --deployment <미리보기 URL> -- <curl 옵션>`으로 한다(Git Bash에서는 `MSYS_NO_PATHCONV=1`). 폰 리허설과 시연은 공개된 Production 주소로 한다.
- CLI로 직접 올릴 때(`npx vercel deploy`, `--prod`)는 `.vercelignore`가 `.env*`를 업로드에서 뺀다. CLI 기본 제외는 `.env.local`뿐이라, 이 파일이 없으면 키가 든 다른 env 파일(예: `.env.demo`)이 함께 올라간다.
- `vercel link`가 `.gitignore`에 `.env*` 줄을 덧붙인다. `!.env.example` 뒤에 붙어 `.env.example`이 무시되므로 되돌린다.
- 배포 삭제(`vercel rm`)는 CLI가 사람의 확인을 요구한다. 안내대로 `--confirm-name <URL>`을 붙여 다시 실행한다.

## 5. 실제 서비스로 확인한 것

구현 중에는 가짜 AI와 메모리 저장소로만 테스트했다. 아래는 실제 Gemini, Supabase, Vercel, 브라우저로 확인한 결과다.
curl 예시는 `BASE`(배포 또는 로컬 주소)를 셸 변수로 둔다. 토큰은 `x-participant-token` 헤더로 보낸다.

- [x] **1. Gemini 번역 호출과 스키마 수락** (2026-12-12, `gemini-3.5-flash-lite`: 스키마 수락, 일반 문장 ok, 협박 문장 blocked/coercion)
  `npx tsx scripts/try-translate.ts "너는 맨날 설거지를 미루잖아. 진짜 이기적이야."` 기대: safety ok, 바뀐 부분 3개 안팎.
  `npx tsx scripts/try-translate.ts "<위협하는 문장>"` 기대: blocked.
- [x] **2. 시연 대본 문구 비교** (2026-12-12: 실제 출력이 B 입장에 없는 요구를 지어내 프롬프트를 고쳤다. 예비 응답 `src/lib/ai/demo-script.ts`는 그대로 둔다)
  시연 B 입장, A 보충, 둘 다 원하는 것을 실제로 돌려 예비 응답과 비교한다. 실제 AI로 시연하면 B가 고를 문장(`요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.`)이 번역문에 없을 수 있으니 화면의 비슷한 문장을 고른다. 질문은 보내기 전에 번역되어 확인 화면에 나온다.
- [x] **3. Supabase 저장소 계약 테스트** (2026-12-12: 7개 모두 passed)
  3장의 `SUPABASE_TEST_*` 명령. "skipped"가 아닌 "passed"인지 본다.
- [x] **4. API 스모크** (2026-12-12, 로컬+실제 Supabase·Gemini: 생성, 조회, 참가, 토큰 없음 403, 세 번째 참가 409, 입장 제출 후 B 응답에 원문 없음, broadcast 202)
  ```bash
  curl -s -X POST "$BASE/api/rooms" -H "content-type: application/json" \
    -d '{"relationship":{"kind":"friend","customLabel":null},"hierarchy":null}'
  # -> {"roomId":"...","token":"..."}
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_A"   # stage: waiting_join
  ```
- [x] **5. 브라우저 두 창, 실시간** (2026-12-13: Realtime으로 1초 안에 바뀜. 폴링 대체 경로는 자동 테스트로만 검증)
- [x] **6. 375px 폭 말버릇 거울** (2026-12-13: 스크롤 없이 한 화면. 이때 반말 원문이 존댓말로 번역돼 프롬프트를 고쳤다)
- [x] **7. 위협 문장 세 번** (2026-12-13, Flash: 1·2번째에 상대 화면은 `상대가 입장을 정리하고 있어요`만, 세 번째 뒤 양쪽 모두 `이 대화는 여기서 멈춰요`)
- [x] **8. 전체 시연 시나리오(`?demo=1`)** (2026-12-13, Flash: 끝까지 막힘 없음. 번역이 5초쯤 걸려 생각 단계를 LOW로 낮춤)
  룸메이트 설거지 갈등 → A 입장과 말버릇 거울 → B 입장 → B가 문장 하나를 골라 질문 → 번역본 확인 후 보내기 → A가 번역된 질문을 보고 보충·승인 → 둘 다 원하는 것.
- [x] **9. 누출 점검(배포본)** (2026-12-13, 미리보기+시연용 Supabase: 입장 제출, 승인, 전달, 한쪽 동의 시점 모두 상대 원문 없음(양방향). 둘 다 동의한 뒤에만 보임. 2026-12-13 Production에서 입장 제출 직후도 한 번 더 확인)
  ```bash
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_B" > view-1.json  # A가 입장 제출 직후
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_B" > view-2.json  # A가 승인한 뒤
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_B" > view-3.json  # 전달된 뒤
  grep -E "맨날|이기적" view-1.json view-2.json view-3.json   # 기대: 일치 없음(종료 코드 1)
  ```
  이어서 아래 시점에도 상대(받는 쪽)의 GET 화면에 보낸 사람의 원문이 없는지 같은 방식으로 확인한다. 날짜는 아직 기록하지 않았다.
  - (a) 상대가 프로필을 정하기 전에 입장을 제출해 번역을 기다리는(pending) 때
  - (b) 질문이 `drafting`(번역본 확인 전)인 때
  - (c) 질문을 보낸 뒤: 원래 질문 문장은 없고 번역된 질문만 보여야 한다
- [x] **10. 예비 경로(잘못된 키)** (2026-12-13: 프로젝트 환경 변수는 그대로 두고 `vercel deploy --env GEMINI_API_KEY=<잘못된 값>`으로 일회용 미리보기를 만들어 확인. 대본 문장은 입장 → 승인 → 둘 다 원하는 것 → 더 얘기해 봐요 → 보충 → 공개까지 진행, 대본 밖 문장은 503 `ai_unavailable`. 확인 후 그 배포는 `vercel rm`으로 삭제)
- [ ] **11. 폰 두 대 리허설** (미실시: 2026-12-13 건너뜀)
  실제 폰 두 대(한 대는 모바일 데이터)로 시연 시나리오를 2분 안에 두 번. 아래 표에 기록한다.

### 리허설 기록

| 회차 | 걸린 시간 | 막힌 곳 / 메모 |
| --- | --- | --- |
| 1 | | |
| 2 | | |
