const ENDERS = new Set(['.', '?', '!', '…', '。']);
const CLOSERS = new Set(['"', "'", '”', '’', ')', ']', '」', '』']);

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/** 받은 번역문을 문장으로 나눈다. 각 문장은 text의 비어 있지 않은 trim된 부분 문자열이다. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const push = (end: number) => {
    const s = text.slice(start, end).trim();
    if (s) out.push(s);
  };

  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\n') {
      push(i);
      i += 1;
      start = i;
    } else if (ENDERS.has(c) && !(c === '.' && isDigit(text[i - 1]) && isDigit(text[i + 1]))) {
      let j = i + 1;
      while (j < text.length && (ENDERS.has(text[j]) || CLOSERS.has(text[j]))) j += 1;
      push(j);
      i = j;
      start = j;
    } else {
      i += 1;
    }
  }
  push(text.length);
  return out;
}
