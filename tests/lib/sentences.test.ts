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
