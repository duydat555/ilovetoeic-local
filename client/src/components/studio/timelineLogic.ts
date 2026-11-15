// Pure editing rules for the subtitle timeline. No imports, so they can be unit-tested with plain Node.

export interface Segment {
  id: string;
  start: number;
  end: number;
  text: string;
  translation: string;
  words: string[];
}

export const MIN_LENGTH = 0.3;
const round = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const indexOf = (segments: Segment[], id: string) => segments.findIndex((s) => s.id === id);

/** Slide a segment without leaving the recording or crossing its neighbours. */
export const moveSegment = (segments: Segment[], id: string, delta: number, duration: number): Segment[] => {
  const i = indexOf(segments, id);
  if (i < 0) return segments;
  const seg = segments[i];
  const length = seg.end - seg.start;
  const lo = i > 0 ? segments[i - 1].end : 0;
  const hi = i < segments.length - 1 ? segments[i + 1].start : duration;
  const start = clamp(seg.start + delta, lo, Math.max(lo, hi - length));
  return segments.map((s, n) => (n === i ? { ...s, start: round(start), end: round(start + length) } : s));
};

/** Drag one edge to `time`, keeping at least MIN_LENGTH and staying clear of the neighbours. */
export const resizeSegment = (segments: Segment[], id: string, edge: 'start' | 'end', time: number, duration: number): Segment[] => {
  const i = indexOf(segments, id);
  if (i < 0) return segments;
  const seg = segments[i];
  if (edge === 'start') {
    const lo = i > 0 ? segments[i - 1].end : 0;
    const start = clamp(time, lo, seg.end - MIN_LENGTH);
    return segments.map((s, n) => (n === i ? { ...s, start: round(start) } : s));
  }
  const hi = i < segments.length - 1 ? segments[i + 1].start : duration;
  const end = clamp(time, seg.start + MIN_LENGTH, hi);
  return segments.map((s, n) => (n === i ? { ...s, end: round(end) } : s));
};

export const nextId = (segments: Segment[]): string => {
  const used = new Set(segments.map((s) => s.id));
  let n = segments.length + 1;
  while (used.has(`s${n}`)) n += 1;
  return `s${n}`;
};

/** Cut a segment in two at `time`. The words are shared out in proportion to the cut; the translation stays with the first
 *  half and the second half gets an empty one, because a translation cannot be cut mechanically. */
export const splitSegment = (segments: Segment[], id: string, time: number): Segment[] => {
  const i = indexOf(segments, id);
  if (i < 0) return segments;
  const seg = segments[i];
  if (time - seg.start < MIN_LENGTH || seg.end - time < MIN_LENGTH) return segments;
  const tokens = seg.text.split(/\s+/).filter(Boolean);
  const share = (time - seg.start) / (seg.end - seg.start);
  const cut = tokens.length > 1 ? clamp(Math.round(tokens.length * share), 1, tokens.length - 1) : tokens.length;
  const firstText = tokens.slice(0, cut).join(' ');
  const secondText = tokens.slice(cut).join(' ');
  const inText = (text: string) => (w: string) => text.toLowerCase().includes(w.toLowerCase());
  const first: Segment = { ...seg, end: round(time), text: firstText, words: seg.words.filter(inText(firstText)) };
  const second: Segment = {
    id: nextId(segments), start: round(time), end: seg.end, text: secondText, translation: '', words: seg.words.filter(inText(secondText)),
  };
  return [...segments.slice(0, i), first, second, ...segments.slice(i + 1)];
};

/** Join a segment with the one after it. */
export const mergeWithNext = (segments: Segment[], id: string): Segment[] => {
  const i = indexOf(segments, id);
  if (i < 0 || i >= segments.length - 1) return segments;
  const a = segments[i];
  const b = segments[i + 1];
  const merged: Segment = {
    ...a, end: b.end, text: `${a.text} ${b.text}`.trim(), translation: `${a.translation} ${b.translation}`.trim(),
    words: [...a.words, ...b.words.filter((w) => !a.words.includes(w))].slice(0, 6),
  };
  return [...segments.slice(0, i), merged, ...segments.slice(i + 2)];
};

export const deleteSegment = (segments: Segment[], id: string): Segment[] => segments.filter((s) => s.id !== id);

/** Insert an empty 2-second segment at `time` if that spot is free (otherwise in the next free gap). */
export const addSegment = (segments: Segment[], time: number, duration: number): Segment[] => {
  const length = 2;
  let start = clamp(time, 0, Math.max(0, duration - MIN_LENGTH));
  for (const s of segments) {
    if (start >= s.start && start < s.end) start = s.end;
  }
  const next = segments.find((s) => s.start >= start);
  const end = Math.min(start + length, next ? next.start : duration);
  if (end - start < MIN_LENGTH) return segments;
  const added: Segment = { id: nextId(segments), start: round(start), end: round(end), text: '', translation: '', words: [] };
  return [...segments, added].sort((x, y) => x.start - y.start);
};

export const formatTime = (seconds: number): string => {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};

/** Seconds between ruler ticks so labels never crowd, whatever the zoom. */
export const rulerStep = (pxPerSecond: number): number => {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  return steps.find((s) => s * pxPerSecond >= 70) ?? 600;
};

/** What still blocks publishing, in words the admin understands. */
export const publishProblems = (segments: Segment[]): string[] => {
  const problems: string[] = [];
  if (segments.length === 0) return ['Chưa có câu nào.'];
  segments.forEach((s, n) => {
    if (!s.text.trim()) problems.push(`Câu ${n + 1}: chưa có nội dung.`);
    else if (!s.translation.trim()) problems.push(`Câu ${n + 1}: chưa có bản dịch.`);
    else if (s.words.length === 0) problems.push(`Câu ${n + 1}: chưa chọn từ cần điền.`);
  });
  return problems;
};
