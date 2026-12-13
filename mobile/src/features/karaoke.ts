// Karaoke timing of a lesson sentence (same rules as the web app:
// client/src/components/listening/shadowing/shadowLogic.ts).
export interface WordTiming {
  start: number;
  end: number;
}

const letters = (w: string) =>
  Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, "").length);

/** Spread [start, end] over the words in proportion to their length (lessons without word marks). */
export const estimateWordTimings = (
  words: string[],
  start: number,
  end: number,
): WordTiming[] => {
  if (words.length === 0) return [];
  const total = Math.max(0.2, end - start);
  const weights = words.map((w) => letters(w) + 1.2);
  const sum = weights.reduce((a, b) => a + b, 0);
  let cursor = start;
  return weights.map((wt) => {
    const d = (wt / sum) * total;
    const t = { start: cursor, end: cursor + d };
    cursor += d;
    return t;
  });
};

/** Real word marks when they line up with the displayed words, otherwise an estimate. */
export const resolveWordTimings = (
  words: string[],
  marks: { start: number; end: number }[] | null | undefined,
  start: number,
  end: number,
): WordTiming[] => {
  if (
    marks &&
    marks.length === words.length &&
    marks.every((m) => Number.isFinite(m.start) && Number.isFinite(m.end))
  )
    return marks.map((m) => ({
      start: m.start,
      end: Math.max(m.end, m.start + 0.05),
    }));
  return estimateWordTimings(words, start, end);
};

/** Index of the word being spoken at absolute time `t`: the last word that started, -1 before the first. */
export const activeWordAt = (timings: WordTiming[], t: number): number => {
  let idx = -1;
  for (let i = 0; i < timings.length; i++) {
    if (t >= timings[i].start) idx = i;
    else break;
  }
  return idx;
};

export const splitWords = (text: string): string[] =>
  text.split(/\s+/).filter(Boolean);
