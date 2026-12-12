export interface Segment { text: string; marked: boolean }

/** 왼쪽부터 각 구절의 첫 등장(이미 강조한 범위와 겹치지 않는 것)을 강조한다. 조각을 이으면 원문과 같다. */
export function segmentByPhrases(text: string, phrases: string[]): Segment[] {
  const ranges: { start: number; end: number }[] = [];
  for (const phrase of phrases) {
    if (phrase === '') continue;
    let from = 0;
    for (;;) {
      const start = text.indexOf(phrase, from);
      if (start === -1) break;
      const end = start + phrase.length;
      if (ranges.some((r) => start < r.end && end > r.start)) {
        from = start + 1;
        continue;
      }
      ranges.push({ start, end });
      break;
    }
  }
  ranges.sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) segments.push({ text: text.slice(pos, r.start), marked: false });
    segments.push({ text: text.slice(r.start, r.end), marked: true });
    pos = r.end;
  }
  if (pos < text.length) segments.push({ text: text.slice(pos), marked: false });
  return segments.length === 0 ? [{ text, marked: false }] : segments;
}
