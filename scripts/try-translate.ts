// 일회용 확인 스크립트: npx tsx scripts/try-translate.ts "원문"
import { existsSync } from 'node:fs';
import { createGeminiAi, geminiGenerateFn } from '../src/lib/ai/gemini';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('GEMINI_API_KEY가 없어요 (.env.local)');
  process.exit(1);
}
const original = process.argv[2];
if (!original) {
  console.error('사용법: npx tsx scripts/try-translate.ts "원문"');
  process.exit(1);
}

const ai = createGeminiAi({
  model: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  generate: geminiGenerateFn(apiKey),
});

ai.translate({
  original,
  recipientProfile: { hurtBy: '성격을 지적받으면 마음이 닫혀요', hearWell: '상황을 차분하게 설명해 주면 잘 들려요' },
  relationship: { kind: 'custom', customLabel: '룸메이트' },
  hierarchy: null,
  previousTranslation: null,
  questionAbout: null,
  clarification: null,
})
  .then((r) => console.log(JSON.stringify(r, null, 2)))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
