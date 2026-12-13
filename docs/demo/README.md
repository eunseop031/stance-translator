# 시연 화면 캡처

Production 시연 주소(`https://stance-translator.vercel.app/?demo=1`)에서 시연 대본(룸메이트 설거지 갈등, 관계 `친구`)을 처음부터 끝까지 진행하며 찍은 화면이다.

- 촬영: 2026-12-13, 폰 화면 크기(iPhone 13, 390×844) 두 창 A·B, 화면 전체 길이
- 번역은 실제 AI 출력이라 다시 찍으면 문장이 달라질 수 있다. 실제 번역문에는 대본의 B 질문 대상 문장이 없어서 화면에 나온 비슷한 문장을 골랐다(`docs/deploy.md` 리허설 2번 참고).

## 1. 방 만들기와 초대

| A: 첫 화면 | A: 초대 링크 | B: 입장 |
|---|---|---|
| ![A 첫 화면](screenshots/01-A-home.png) | ![A 초대 링크](screenshots/02-A-invite.png) | ![B 입장](screenshots/03-B-join.png) |

A가 관계를 고르고 방을 만든 뒤 링크를 보낸다. B는 링크로 들어온다.

## 2. 프로필

| A 프로필 | B 프로필 |
|---|---|
| ![A 프로필](screenshots/04-A-profile.png) | ![B 프로필](screenshots/05-B-profile.png) |

각자 상처받는 말과 잘 들리는 말을 적는다. 번역할 때 받는 사람의 프로필이 근거로 쓰인다.

## 3. 입장 쓰기

| A 입장 | B 입장 |
|---|---|
| ![A 입장](screenshots/06-A-stance.png) | ![B 입장](screenshots/07-B-stance.png) |

## 4. 말버릇 거울 (대표 장면)

| A의 거울 | B의 거울 | A 승인 후 대기 |
|---|---|---|
| ![A 말버릇 거울](screenshots/08-A-mirror.png) | ![B 말버릇 거울](screenshots/09-B-mirror.png) | ![A 승인 후 대기](screenshots/10-A-approved-waiting.png) |

내가 쓴 글에서 바뀐 부분을 표시하고, 무엇을 왜 바꿨는지 보여 준다. A의 "이기적이야 → 서운하고 지쳤어"에는 B 프로필("성격을 지적받으면 마음이 닫혀요")이 근거로 붙는다. 승인한 쪽은 상대가 마칠 때까지 기다리고, 상대의 원문은 보이지 않는다.

## 5. 전달과 "둘 다 원하는 것"

| A가 받은 말 | B가 받은 말 |
|---|---|
| ![A 전달](screenshots/11-A-delivered.png) | ![B 전달](screenshots/12-B-delivered.png) |

둘 다 승인하면 번역문이 서로에게 건너가고 "둘 다 원하는 것" 한 줄이 붙는다.

## 6. 더 얘기해 봐요: B의 질문

| 문장 고르기와 질문 | 질문 번역 확인 |
|---|---|
| ![B 질문 작성](screenshots/13-B-clarify-draft.png) | ![B 질문 확인](screenshots/14-B-clarify-review.png) |

B는 받은 번역문에서 문장 하나를 골라 질문한다. 질문도 번역되고, B가 번역본을 확인한 뒤 보낸다.

## 7. A의 보충과 B의 수신

| A: 질문 도착 | A: 보충 쓰기 | A: 보충의 거울 | B: 보충 수신 | A: 보충을 보낸 뒤 |
|---|---|---|---|---|
| ![A 질문 도착](screenshots/15-A-incoming-question.png) | ![A 보충 쓰기](screenshots/16-A-supplement.png) | ![A 보충 거울](screenshots/17-A-supplement-mirror.png) | ![B 보충 수신](screenshots/18-B-supplement-received.png) | ![A 마지막](screenshots/19-A-final.png) |

A에게는 B가 고른 문장과 번역된 질문만 보인다. A가 직접 쓴 보충도 거울을 거쳐 승인해야 건너간다. B 화면에는 "내가 물어본 것" 아래에 A의 보충 번역문이 붙는다. 이번 촬영에서는 AI가 보충을 고칠 곳이 없다고 보고 원문과 같은 번역을 돌려줘서(바뀐 부분 없음) B가 받은 문장도 A가 쓴 글과 같다.
