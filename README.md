# 입장 번역기 (stance-translator)

다툰 두 사람이 각자 쓴 입장을, 받는 사람에게 들리는 말로 번역해 전달하는 웹앱.
말은 보내는 사람과 받는 사람 둘 다 동의해야만 건너간다. 판결 대신 번역.

설계 문서: [docs/superpowers/specs/2026-12-12-stance-translator-design.md](docs/superpowers/specs/2026-12-12-stance-translator-design.md)

## 실행 방법

1. `cp .env.example .env.local` 후 값 6개를 채우고 `npm install`
2. `npm run dev` (테스트는 `npm test`)
3. Supabase 설정, Vercel 배포, 미뤄 둔 확인 목록은 [docs/deploy.md](docs/deploy.md)
