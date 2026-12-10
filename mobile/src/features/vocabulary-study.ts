import type { SavedWord } from "../services/vocabulary";
/**
 * `listening` = web "Nghe – viết": hear the word, type it. `recall` picks the
 * English word for a meaning; `scramble`, `fill`, `cloze` and `guess` are the
 * web practice-hub games (rules in `vocabulary-games.ts`).
 */
export type StudyMode =
  | "flashcards"
  | "meaning"
  | "typing"
  | "listening"
  | "recall"
  | "scramble"
  | "fill"
  | "cloze"
  | "guess";
export function normalizeAnswer(value: string) {
  return value.trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}
export function prepareDeck(
  words: SavedWord[],
  count: number,
  reviewOnly: boolean,
  random = Math.random,
) {
  const seen = new Set<string>();
  const deck = words.filter((w) => {
    if (
      !w.word.trim() ||
      !w.meaningVi.trim() ||
      seen.has(w.id) ||
      (reviewOnly && w.remembered)
    )
      return false;
    seen.add(w.id);
    return true;
  });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return count > 0 ? deck.slice(0, count) : deck;
}
export function meaningChoices(
  word: SavedWord,
  all: SavedWord[],
  random = Math.random,
) {
  const other = [...new Set(all.map((w) => w.meaningVi.trim()))].filter(
    (v) => v && v !== word.meaningVi.trim(),
  );
  for (let i = other.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [other[i], other[j]] = [other[j], other[i]];
  }
  const choices = [...other.slice(0, 3), word.meaningVi.trim()];
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

/** Words a learner can pick from a long-pressed passage, in reading order. */
export function lookupCandidates(text: string, limit = 60) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const match of text.matchAll(/[A-Za-z][A-Za-z'’-]*[A-Za-z]/g)) {
    const word = match[0].replace(/’/g, "'");
    const key = word.toLocaleLowerCase("en");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length >= limit) break;
  }
  return out;
}
/** The sentence around `word` (the context the web sends with a selection). */
export function sentenceFor(text: string, word: string, max = 300) {
  const clean = text.replace(/\s+/g, " ").trim();
  const sentences = clean.match(/[^.!?]+[.!?]*/g) ?? [clean];
  const key = word.toLocaleLowerCase("en");
  const found =
    sentences.find((s) =>
      new RegExp(`(^|[^A-Za-z])${escapeRegExp(key)}([^A-Za-z]|$)`, "i").test(s),
    ) ?? clean;
  return found.trim().slice(0, max);
}
const escapeRegExp = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Plain text from question/passage HTML, for the dictionary context. */
export function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h\d)>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .replace(/(\.\s*){2,}/g, ". ")
    .trim();
}
/** "a · b" without empty parts (no dangling separators). */
export const joinParts = (...parts: (string | undefined | null)[]) =>
  parts
    .map((p) => (p || "").trim())
    .filter(Boolean)
    .join(" · ");
