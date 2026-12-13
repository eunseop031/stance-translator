import type { Profile, Relationship, Translation } from '@/domain/types';

/** 앞뒤 공백을 지우고 연속 공백을 하나로 만든다. 예비 응답의 조회 키. */
export function normalizeKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

const A_PROFILE: Profile = {
  hurtBy: '무시당하는 느낌이 들면 상처받아요',
  hearWell: '구체적으로 뭘 원하는지 말해주면 잘 들려요',
};
const B_PROFILE: Profile = {
  hurtBy: '성격을 지적받으면 마음이 닫혀요',
  hearWell: '상황을 차분하게 설명해 주면 잘 들려요',
};

export const DEMO_SCRIPT: {
  relationship: Relationship;
  A: { profile: Profile; stance: string; supplement: string };
  B: { profile: Profile; stance: string; clarification: { phrase: string; question: string } };
} = {
  relationship: { kind: 'friend', customLabel: null },
  A: {
    profile: A_PROFILE,
    stance: '너는 맨날 설거지를 미루잖아. 진짜 이기적이야.',
    supplement: '어제도 내가 퇴근하고 와서 혼자 다 했잖아. 그때 좀 지쳤어.',
  },
  B: {
    profile: B_PROFILE,
    stance: '나도 바빠서 그런 건데 매번 잔소리하니까 집에 오기 싫어.',
    clarification: {
      phrase: '요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.',
      question: '어떤 때 그렇게 느꼈는지 알려줄래?',
    },
  },
};

// A의 입장은 B에게, B의 입장은 A에게, A의 보충은 B에게 가는 번역이다.
const translationA: Translation = {
  text: '요즘 설거지가 쌓여 있으면 나 혼자만 신경 쓰는 것 같아서 서운했어.',
  changes: [
    {
      original: '맨날',
      replacement: null,
      reason: '과장된 표현은 상대가 반박부터 하게 만들 수 있어요.',
      profileBasis: null,
    },
    {
      original: '미루잖아',
      replacement: '쌓여 있으면',
      reason: '상대를 탓하는 말 대신 상황을 그대로 말했어요.',
      profileBasis: null,
    },
    {
      original: '이기적이야',
      replacement: '서운했어',
      reason: '상대의 성격을 판단하는 말 대신 내 감정을 말했어요.',
      profileBasis: B_PROFILE.hurtBy,
    },
  ],
};

const translationB: Translation = {
  text: '나도 바빠서 그런 건데, 같은 얘기를 자꾸 들으니까 집에 오기 싫어.',
  changes: [
    {
      original: '매번 잔소리하니까',
      replacement: '같은 얘기를 자꾸 들으니까',
      reason: '상대의 행동에 이름을 붙이는 말 대신 내가 듣는 상황을 말했어요.',
      profileBasis: null,
    },
  ],
};

const translationSupplement: Translation = {
  text: '어제도 내가 퇴근하고 와서 혼자 다 했어. 그때 좀 지쳤어.',
  changes: [
    {
      original: '했잖아',
      replacement: '했어',
      reason: '따지는 말투 대신 있었던 일을 차분하게 말했어요.',
      profileBasis: B_PROFILE.hearWell,
    },
  ],
};

const translationQuestion: Translation = {
  text: '어떤 때 그렇게 느꼈는지 알려줄 수 있어?',
  changes: [],
};

export const DEMO_RESPONSES: {
  translations: Record<string, Translation>;
  sharedWant: { translationFromA: string; translationFromB: string; text: string };
} = {
  translations: {
    [normalizeKey(DEMO_SCRIPT.A.stance)]: translationA,
    [normalizeKey(DEMO_SCRIPT.B.stance)]: translationB,
    [normalizeKey(DEMO_SCRIPT.A.supplement)]: translationSupplement,
    [normalizeKey(DEMO_SCRIPT.B.clarification.question)]: translationQuestion,
  },
  sharedWant: {
    translationFromA: translationA.text,
    translationFromB: translationB.text,
    text: '둘 다 집에서 서로 편하고 덜 서운하게 지내고 싶어해요.',
  },
};
