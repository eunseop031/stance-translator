# 입장 번역기 (stance-translator)

다툰 두 사람이 각자 쓴 입장을, 받는 사람에게 들리는 말로 번역해 전달하는 웹앱.
말은 보내는 사람과 받는 사람 둘 다 동의해야만 건너간다. 판결 대신 번역.

- 서비스: https://stance-translator.vercel.app (시연: https://stance-translator.vercel.app/?demo=1)
- 설계 문서: [docs/superpowers/specs/2026-12-12-stance-translator-design.md](docs/superpowers/specs/2026-12-12-stance-translator-design.md)
- 배포와 운영: [docs/deploy.md](docs/deploy.md)

## 흐름

1. A가 방을 만들고 초대 링크를 보낸다. B가 링크로 들어온다.
2. 두 사람이 각자 프로필(상처받는 말, 잘 들리는 말)을 적는다. 프로필은 건너뛸 수 있고, 내 프로필을 낸 사람은 상대가 마치길 기다리지 않고 바로 입장을 쓴다.
3. 각자 입장을 쓰면 AI가 상대 프로필에 맞춰 번역한다. **말버릇 거울**이 무엇을 왜 바꿨는지 보여 준다. 보내는 사람이 승인해야 건너간다.
4. 둘 다 승인하면 번역문이 서로에게 전달되고, "둘 다 원하는 것" 한 줄이 붙는다.
5. 받는 사람은 "더 얘기해 봐요"로 받은 번역문에서 문장 하나를 골라 한 번 물을 수 있다. 질문도 번역되고, 번역본을 확인한 뒤 보낸다.
6. 상대의 원문과 원래 질문은 어떤 화면에도 나오지 않는다. 위협·폭력·자해·협박 글은 번역하지 않고, 세 번 거부되면 대화를 멈춘다.

## 기술 구성

- Next.js 16 (App Router), TypeScript, Tailwind
- Gemini (`@google/genai`): 번역과 "둘 다 원하는 것". 응답은 JSON 스키마로 받고 생각 단계는 LOW
- Supabase: `rooms` 테이블 하나(RLS 켬, 정책 없음, 서버만 service 키로 접근). Realtime broadcast로 "바뀌었다" 신호만 보내고, 브라우저는 4초 폴링을 함께 쓴다
- Vercel: main에 머지하면 Production, 브랜치에 푸시하면 Preview가 자동 배포된다

```
src/
├── domain/      # 방 상태와 순수 전이 함수, viewFor(상대 원문을 가리는 유일한 관문)
├── lib/ai/      # Gemini 호출, 프롬프트, 시연 대본 예비 응답
├── server/      # 저장소(Supabase/메모리), 알림, room-service, API 공통
├── client/      # API 호출, useRoomView(실시간+폴링)
├── components/  # 화면
└── app/         # 페이지와 API 라우트
```

## 실행 방법

```bash
cp .env.example .env.local   # 값 6개를 채운다(docs/deploy.md 1장)
npm install
npm run dev                  # http://localhost:3000
npm test                     # 가짜 AI와 메모리 저장소로 도는 전체 테스트
```

- 모델: 개발, 시연, 배포 모두 `gemini-3.5-flash-lite`. 바뀐 부분을 빠뜨리면 `gemini-3.8-flash`로 바꾼다.
- `?demo=1`: 프로필, 입장, 질문, 보충 칸에 시연 대본을 채우는 버튼이 나온다. 초대 링크에도 따라간다.
- AI를 쓸 수 없을 때(키 오류, 한도 초과 등) 시연 대본 문장은 저장해 둔 예비 응답으로 진행된다. 대본 밖 문장은 503 `ai_unavailable`.
- 번역 한 번 확인: `npx tsx scripts/try-translate.ts "원문"`
