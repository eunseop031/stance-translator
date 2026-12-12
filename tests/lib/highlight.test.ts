import { expect, test } from 'vitest';
import { segmentByPhrases } from '@/lib/highlight';

const SPEC = '너는 맨날 설거지를 미루잖아. 진짜 이기적이야.';

test('segmentByPhrases marks spec example', () => {
  const segs = segmentByPhrases(SPEC, ['맨날', '미루잖아', '이기적이야']);
  expect(segs.filter((s) => s.marked).map((s) => s.text)).toEqual(['맨날', '미루잖아', '이기적이야']);
  expect(segs.map((s) => s.text).join('')).toBe(SPEC);
});

test('segmentByPhrases ignores phrases not in text', () => {
  const segs = segmentByPhrases(SPEC, ['없는말', '', '맨날']);
  expect(segs.filter((s) => s.marked).map((s) => s.text)).toEqual(['맨날']);
  expect(segs.map((s) => s.text).join('')).toBe(SPEC);
  expect(segmentByPhrases('abc', [])).toEqual([{ text: 'abc', marked: false }]);
});

test('segmentByPhrases handles overlapping and repeated phrases', () => {
  const text = '매번 매번 그래';
  const rep = segmentByPhrases(text, ['매번', '매번']);
  expect(rep.filter((s) => s.marked).map((s) => s.text)).toEqual(['매번', '매번']);
  expect(rep.map((s) => s.text).join('')).toBe(text);

  const over = segmentByPhrases('abcdef', ['abcd', 'cdef']);
  expect(over.filter((s) => s.marked).map((s) => s.text)).toEqual(['abcd']);
  expect(over.map((s) => s.text).join('')).toBe('abcdef');
});
