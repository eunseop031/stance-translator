// 고정 문구 — 정확히 이대로 사용한다.
export const COPY = {
  subtitle: '판결 대신 번역',
  firstNotice: '시연용 서비스이며 입력 내용이 AI 제공사로 전송됩니다',
  profileHurtBy: '나는 이런 말에 상처받아요',
  profileHearWell: '나는 이렇게 말하면 잘 들려요',
  otherIsOrganizing: '상대가 입장을 정리하고 있어요',
  roomClosed: '이 대화는 여기서 멈춰요',
  talkMore: '더 얘기해 봐요',
  viewOriginal: '원문 보기',
  approve: '승인',
  retranslate: '다시 번역',
  keepMyMeaning: (phrase: string) => `"${phrase}" 부분은 내 뜻을 살려줘`,
  talkMoreNotice: '보낸 사람에게 이 구절과 질문이 표시돼요',
  supplementDeclined: '상대가 원래 표현을 유지했어요',
  commonGround: '둘 다 원하는 것',
  hotlines: [
    { label: '여성긴급전화 1366', tel: '1366' },
    { label: '자살예방상담 109', tel: '109' },
    { label: '경찰 112', tel: '112' },
  ],
  progress: [
    { at: 0, text: '글을 읽고 있어요' },
    { at: 1500, text: '상대에게 잘 들리는 표현을 고르고 있어요' },
    { at: 3500, text: '바뀐 부분을 정리하고 있어요' },
    { at: 8000, text: '조금만 더 기다려 주세요' },
  ],
  profileBasis: (profileBasis: string) => `(상대 프로필: "${profileBasis}")`,
} as const;
