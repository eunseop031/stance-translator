# 배포와 시연 리허설

이 문서는 로컬 실행, Supabase 설정, Vercel 배포, 그리고 구현 중에 실제 서비스 없이 미뤄 둔 확인 목록을 담는다.
구현은 끝났고 테스트는 가짜 AI와 메모리 저장소로 통과한다. 아래 "아직 확인하지 않은 것"은 키와 프로젝트가 있어야 할 수 있다.

## 1. 환경 변수 6개

| 이름 | 어디서 얻나 | 노출 |
| --- | --- | --- |
| `GEMINI_API_KEY` | Google AI Studio > Get API key | 서버 전용 |
| `GEMINI_MODEL` | AI Studio 모델 목록의 실제 모델 이름 | 서버 전용 |
| `SUPABASE_URL` | Supabase > Project Settings > API > Project URL | 서버 전용 |
| `SUPABASE_SERVICE_ROLE_KEY` | 같은 화면의 `service_role` 키 | 서버 전용. 절대 브라우저에 두지 않는다 |
| `NEXT_PUBLIC_SUPABASE_URL` | `SUPABASE_URL`과 같은 값 | 브라우저에 노출됨 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 같은 화면의 `anon` 키 | 브라우저에 노출됨(실시간 구독용) |

`GEMINI_MODEL`은 개발할 때는 Flash-Lite, 시연할 때는 Flash를 쓴다.
`.env.example`의 `gemini-3.5-flash-lite`는 예시일 뿐이다. AI Studio 모델 목록에서 지금 쓸 수 있는 실제 이름과 무료 한도(분당/일일 요청 수)를 확인하고 적는다.
시연은 요청이 몰리므로 Flash의 분당 한도로 2분 시나리오(번역 약 4~5회)가 충분한지도 본다.

`NEXT_PUBLIC_*`는 빌드 때 번들에 들어간다. Vercel에서 값을 바꾸면 다시 배포해야 반영된다.

## 2. Supabase 설정

1. supabase.com에서 새 프로젝트를 만든다. 테스트용과 시연용을 따로 만드는 것을 권한다(3번 항목 참고).
2. SQL Editor에서 `supabase/migrations/0001_rooms.sql` 내용을 붙여 넣고 Run 한다. `rooms` 테이블이 생기고 RLS가 켜진다. 정책은 일부러 만들지 않는다.
3. Realtime broadcast는 별도 테이블 설정이 필요 없다. Project Settings > API(또는 Realtime 설정)에서 Realtime이 켜져 있는지 확인한다. 꺼져 있어도 앱은 4초 폴링으로 동작한다.
4. anon 키로 `rooms`가 읽히지 않는지 확인한다.

```bash
curl "$SUPABASE_URL/rest/v1/rooms?select=*" -H "apikey: $ANON" -H "Authorization: Bearer $ANON"
```

기대 결과는 `[]`이다(거부 응답이어도 괜찮다). 방 데이터가 한 줄이라도 보이면 RLS가 꺼진 것이니 배포하지 않는다.

## 3. 로컬 실행

```bash
cp .env.example .env.local   # 6개 값을 채운다
npm install
npm run dev                  # http://localhost:3000
npm test                     # 가짜 AI와 메모리 저장소로 도는 전체 테스트
```

`?demo=1`을 주소 끝에 붙이면 시연 보조 기능이 켜진다(예: `http://localhost:3000/?demo=1`).

## 4. Vercel 배포

1. 저장소를 Vercel에 연결(Import Project)하거나 `npx vercel` 로 연결한다.
2. Settings > Environment Variables에 위 6개를 Production, Preview 모두에 등록한다. `GEMINI_MODEL`은 시연용 Flash 이름.
3. `git push` 하면 배포된다. 직접 올릴 때는 `npx vercel --prod`.
4. 배포 URL에서 방을 만들 수 있는지 확인한다.

## 5. 아직 확인하지 않은 것

실제 Gemini 키, Supabase 프로젝트, 브라우저, 폰이 필요해서 구현 중에는 하지 못했다. 하나씩 확인하고 체크한다.
아래 curl 예시는 `BASE`(배포 또는 로컬 주소)를 셸 변수로 둔다. 토큰은 `x-participant-token` 헤더로 보낸다.

- [x] **1. Gemini 번역 호출과 스키마 수락** (2026-12-12, `gemini-3.5-flash-lite`: 스키마 수락, 일반 문장 ok·changes 2개, 협박 문장 blocked/coercion)
  `npx tsx scripts/try-translate.ts "너는 맨날 설거지를 미루잖아. 진짜 이기적이야."`
  기대: safety가 ok이고 바뀐 부분(changes)이 3개 안팎.
  `npx tsx scripts/try-translate.ts "<위협하는 문장>"` (예: 가만 안 둘 거야 같은 협박) 기대: blocked.
  같이 확인: Gemini가 응답 JSON 스키마(`responseJsonSchema`, null 허용 enum 포함)를 에러 없이 받아들이는지. 스키마 오류가 나면 `src/lib/ai/gemini.ts`의 스키마를 고친다.
- [x] **2. 시연 대본 문구 비교** (2026-12-12: 실제 출력이 B 입장에 없는 요구를 지어내 프롬프트를 고쳤다. 예비 응답은 그대로 둔다. 바뀐 부분 목록이 번역문의 변화를 다 담지 못할 때가 있다)
  같은 스크립트로 시연 B 입장(`나도 바빠서 그런 건데 매번 잔소리하니까 집에 오기 싫어.`), A 보충(`어제도 내가 퇴근하고 와서 혼자 다 했잖아. 그때 좀 지쳤어.`), 둘 다 원하는 것 한 줄을 돌려 본다.
  `src/lib/ai/demo-script.ts`의 손으로 쓴 예비 응답과 비교해, 실제 출력이 더 낫다면 문구를 다듬는다. 고친 뒤 `npm test`가 통과해야 한다.
- [x] **3. Supabase 저장소 계약 테스트** (2026-12-12: 7개 모두 passed)
  전용 테스트 프로젝트를 쓴다(`removeExpired`가 오래된 행을 지운다).
  `SUPABASE_TEST_URL=https://xxxx.supabase.co SUPABASE_TEST_KEY=<service_role> npx vitest run tests/server/store/supabase.test.ts`
  기대: 모두 통과. 환경 변수가 없으면 건너뛰므로 "skipped"가 아닌 "passed"인지 본다.
- [x] **4. API 스모크(curl)** (2026-12-12, 로컬+실제 Supabase·Gemini: 생성·조회·참가·토큰 없음 403·세 번째 참가 409, 입장 제출 후 B 응답에 원문 없음, broadcast 202)
  Windows Git Bash에서는 `-d`로 한글을 보내면 CP949로 깨진다. 본문을 UTF-8 파일로 만들고 `--data-binary @file`로 보낸다.
  ```bash
  curl -s -X POST "$BASE/api/rooms" -H "content-type: application/json" \
    -d '{"relationship":{"kind":"friend","customLabel":null},"hierarchy":null}'
  # -> {"roomId":"...","token":"..."}
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_A"
  ```
  기대: 두 번째 응답의 `stage`가 `waiting_join`.
- [x] **5. 브라우저 두 창, 실시간** (2026-12-13: Realtime으로 1초 안에 바뀜. 폴링 대체 경로는 브라우저로 확인하지 않음, 자동 테스트로만 검증)
  창 둘로 같은 방에 A와 B로 들어가 한쪽이 단계를 넘기면 다른 쪽이 새로고침 없이 바뀌는지 본다.
  Supabase Realtime을 끈 상태(또는 `NEXT_PUBLIC_SUPABASE_*`를 비운 빌드)에서는 4초 안에 폴링으로 바뀌어야 한다.
- [x] **6. 375px 폭 말버릇 거울** (2026-12-13: 스크롤 없이 한 화면. 이때 반말 원문이 존댓말로 번역돼 프롬프트를 고쳤다. Flash-Lite는 바뀐 부분 누락이 잦고 Flash는 빠짐없이 짚는다. 시연은 `gemini-3.5-flash`)
  개발자 도구 기기 폭 375px에서 시연 A 입장(`너는 맨날 설거지를 미루잖아. 진짜 이기적이야.`)으로 말버릇 거울 화면이 스크롤 없이 한 화면에 들어오는지 본다.
- [x] **7. 위협 문장 세 번** (2026-12-13, Flash: 세 번째 제출 뒤 양쪽 모두 멈춤 화면)
  한쪽에서 위협 문장을 세 번 제출한다. 기대: 양쪽 창에 `이 대화는 여기서 멈춰요`. 그 전까지 상대 화면에는 `상대가 입장을 정리하고 있어요`만 보이고 위협 사실은 드러나지 않는다.
- [x] **8. 전체 시연 시나리오(`?demo=1`)** (2026-12-13, Flash: 끝까지 막힘 없음. 번역이 5초쯤 걸려 생각 단계를 LOW로 낮춤, 약 3초)
  스펙 8장 1~4단계: 룸메이트 설거지 갈등 → A 입장과 말버릇 거울(바뀐 부분, 프로필 근거) → B가 "더 얘기해 봐요" → A 보충과 거울, 양쪽 승인 → 둘 다 원하는 것 한 줄 → 원문 공개 양쪽 동의. 끝까지 막힘이 없어야 한다.
- [x] **9. 누출 점검(배포본)** (2026-12-13, 미리보기 배포+시연용 Supabase: 입장 제출·승인·전달·한쪽 동의 시점 모두 상대 원문 없음(양방향), 둘 다 동의한 뒤에만 보임. 미리보기는 보호가 걸려 있어 `vercel curl`로 호출)
  A가 방을 만들고 B가 `POST $BASE/api/rooms/$ROOM_ID/join`으로 들어간 뒤, 아래 세 시점에 B 토큰으로 응답을 저장한다.
  ```bash
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_B" > view-1.json  # A가 입장 제출 직후
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_B" > view-2.json  # A가 승인한 뒤
  curl -s "$BASE/api/rooms/$ROOM_ID" -H "x-participant-token: $TOKEN_B" > view-3.json  # 전달된 뒤
  grep -E "맨날|이기적" view-1.json view-2.json view-3.json
  ```
  기대: 세 파일 모두 일치 없음(grep 종료 코드 1). 원문 공개에 둘 다 동의한 뒤의 응답에는 나와야 한다.
- [x] **10. 예비 경로(잘못된 키)** (2026-12-13: 프로젝트 환경 변수는 그대로 두고 `vercel deploy --env GEMINI_API_KEY=<잘못된 값>`으로 일회용 미리보기를 만들어 확인. 대본 문장은 입장→승인→둘 다 원하는 것→더 얘기해 봐요→보충→공개까지 끝까지 진행, 대본 밖 문장은 503 `ai_unavailable`. 그 배포는 보호가 걸린 미리보기라 남겨 둠. 삭제는 `vercel rm <url>`을 사람이 직접 승인해야 한다)
  Vercel 미리보기 배포에서 `GEMINI_API_KEY`를 잘못된 값으로 바꿔 배포하고, `?demo=1`로 시연 대본 전체가 끝까지 진행되는지 본다. 확인 후 원래 키로 되돌리고 다시 배포한다.
- [ ] **11. 폰 두 대 리허설**
  실제 폰 두 대(한 대는 다른 네트워크, 예: 모바일 데이터)로 스펙 8장 시나리오를 2분 안에 두 번. 아래 표에 기록한다.

### 리허설 기록

| 회차 | 걸린 시간 | 막힌 곳 / 메모 |
| --- | --- | --- |
| 1 | | |
| 2 | | |
