// Pure helpers for the classic practice modes (no React imports: tested with node --test).

export const TRANSCRIBE_PASS_RATIO = 0.7;

const cleanText = (str: string) =>
  (str || '')
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Share of the reference words the learner typed. A reference word counts once; extra words lower the score. */
export const transcribeRatio = (typed: string, reference: string): number => {
  const target = cleanText(reference).split(' ').filter(Boolean);
  const user = cleanText(typed).split(' ').filter(Boolean);
  const remaining = [...target];
  let matches = 0;
  user.forEach((w) => {
    const at = remaining.indexOf(w);
    if (at !== -1) {
      remaining.splice(at, 1);
      matches += 1;
    }
  });
  return Math.min(1, matches / Math.max(1, target.length, user.length));
};

/** The word to hide in "Chọn từ": the stored blank word, else the longest word, so it is always in the sentence. */
export const pickTargetWord = (text: string, wordsToFill?: string[]): string => {
  const given = (wordsToFill || []).find((w) => w && w.trim());
  if (given) return given.trim();
  const words = ((text || '').match(/[A-Za-z0-9'-]+/g) || [])
    .map((w) => w.replace(/^[-']+|[-']+$/g, ''))
    .filter(Boolean);
  return words.sort((a, b) => b.length - a.length)[0] || text;
};

export const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const maskWord = (text: string, word: string): string =>
  text.replace(new RegExp(`\\b${escapeRegExp(word)}\\b`, 'i'), '_______');

/**
 * Choices for "Chọn nghĩa": the learner hears the English sentence and picks the Vietnamese meaning.
 * Wrong choices come from the sentence's own list, then from other sentences of the set.
 */
export const buildMeaningOptions = (
  correct: string,
  distractors: string[] = [],
  poolMeanings: string[] = [],
  shuffle: <T>(items: T[]) => T[] = (items) => [...items].sort(() => 0.5 - Math.random()),
): string[] => {
  const wrong = new Set<string>();
  distractors.forEach((d) => {
    const v = (d || '').trim();
    if (v && v !== correct) wrong.add(v);
  });
  if (wrong.size < 3) {
    const extra = Array.from(new Set(poolMeanings.map((v) => (v || '').trim()).filter((v) => v && v !== correct && !wrong.has(v))));
    shuffle(extra).slice(0, 3 - wrong.size).forEach((v) => wrong.add(v));
  }
  return shuffle([correct, ...Array.from(wrong).slice(0, 3)]);
};

/* ---------------- Chép cả câu: word comparison (display only; the score stays `transcribeRatio`) ---------------- */

export interface TranscribeStats { ratio: number; matches: number; total: number }

/** Same rule as `transcribeRatio`, with the counts the result card shows ("9/12 từ đúng"). */
export const transcribeStats = (typed: string, reference: string): TranscribeStats => {
  const target = cleanText(reference).split(' ').filter(Boolean);
  const user = cleanText(typed).split(' ').filter(Boolean);
  const remaining = [...target];
  let matches = 0;
  user.forEach((w) => {
    const at = remaining.indexOf(w);
    if (at !== -1) { remaining.splice(at, 1); matches += 1; }
  });
  return { ratio: Math.min(1, matches / Math.max(1, target.length, user.length)), matches, total: target.length };
};

export type DiffPart =
  | { kind: 'eq'; word: string }
  | { kind: 'swap'; typed: string; word: string }
  | { kind: 'miss'; word: string }
  | { kind: 'extra'; typed: string };

const wordKey = (w: string) => cleanText(w).replace(/\s/g, '');

/** Word-by-word comparison of what was typed with the reference (LCS), in reading order of the reference. */
export const diffWords = (typed: string, reference: string): DiffPart[] => {
  const a = (typed || '').split(/\s+/).filter((w) => wordKey(w));
  const b = (reference || '').split(/\s+/).filter((w) => wordKey(w));
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = wordKey(a[i]) === wordKey(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffPart[] = [];
  let dels: string[] = [];
  let inss: string[] = [];
  const flush = () => {
    const pair = Math.min(dels.length, inss.length);
    for (let k = 0; k < pair; k += 1) out.push({ kind: 'swap', typed: dels[k], word: inss[k] });
    for (let k = pair; k < inss.length; k += 1) out.push({ kind: 'miss', word: inss[k] });
    for (let k = pair; k < dels.length; k += 1) out.push({ kind: 'extra', typed: dels[k] });
    dels = [];
    inss = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && wordKey(a[i]) === wordKey(b[j])) {
      flush();
      out.push({ kind: 'eq', word: b[j] });
      i += 1; j += 1;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      inss.push(b[j]); j += 1;
    } else {
      dels.push(a[i]); i += 1;
    }
  }
  flush();
  return out;
};

/** Letter hint for Chép cả câu: first letter of each word, one dash for every other letter. */
export const letterHint = (reference: string): string =>
  (reference || '').split(/\s+/).filter(Boolean)
    .map((w) => w.replace(/[A-Za-z0-9]/g, (c, k) => (k === 0 ? c : '_')))
    .join(' ');
