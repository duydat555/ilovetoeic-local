import type { SavedWord } from "../services/vocabulary";
import {
  normalizeAnswer,
  prepareDeck,
  type StudyMode,
} from "./vocabulary-study";

/** Same normalisation as `wordKey` in services/vocabulary (kept local so this file stays pure). */
const wordKey = (word: string) =>
  word.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");

/** Random source in [0, 1). Injectable so tests are deterministic. */
export type Random = () => number;

export function shuffle<T>(items: readonly T[], random: Random = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function chunk<T>(items: readonly T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

const escapeRegExp = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WORD_CHAR = "A-Za-z0-9À-ɏ";

/** Matches `word` as a whole word (group 1 = the character before it). */
function wholeWord(word: string, flags = "i") {
  return new RegExp(
    `(^|[^${WORD_CHAR}])${escapeRegExp(word.trim()).replace(/\s+/g, "\\s+")}(?![${WORD_CHAR}])`,
    flags,
  );
}

/** True when the example sentence really contains the word (cloze needs it). */
export function exampleContainsWord(word: SavedWord) {
  return !!word.word.trim() && wholeWord(word.word).test(word.exampleEn || "");
}

/** Example sentence with every occurrence of the word replaced by a blank. */
export function clozeSentence(word: SavedWord, blank = "_____") {
  if (!exampleContainsWord(word)) return null;
  return word.exampleEn.replace(
    new RegExp(wholeWord(word.word, "gi").source, "gi"),
    (_m, before: string) => `${before}${blank}`,
  );
}

/** Words usable in a mode (cloze needs an example that contains the word). */
export function eligibleForMode(mode: StudyMode, word: SavedWord) {
  if (!word.word.trim() || !word.meaningVi.trim()) return false;
  return mode === "cloze" ? exampleContainsWord(word) : true;
}

/**
 * Fixed deck for one run: review/all scope, unique words, usable in the mode,
 * shuffled, limited to `count` (0 = all).
 */
export function prepareModeDeck(
  words: SavedWord[],
  mode: StudyMode,
  count: number,
  reviewOnly: boolean,
  random: Random = Math.random,
) {
  const usable = prepareDeck(words, 0, reviewOnly, random).filter((w) =>
    eligibleForMode(mode, w),
  );
  return count > 0 ? usable.slice(0, count) : usable;
}

/** Distinct other English words for a multiple-choice question. */
export function wordChoices(
  word: SavedWord,
  all: SavedWord[],
  random: Random = Math.random,
  options = 4,
  avoidInText = "",
) {
  const target = wordKey(word.word);
  const text = avoidInText.toLocaleLowerCase("en");
  const seen = new Set([target]);
  const others: string[] = [];
  for (const w of all) {
    const key = wordKey(w.word);
    if (!key || seen.has(key)) continue;
    // A distractor already visible in the sentence would give the answer away.
    if (text && wholeWord(w.word).test(text)) continue;
    seen.add(key);
    others.push(w.word.trim());
  }
  return shuffle(
    [...shuffle(others, random).slice(0, options - 1), word.word.trim()],
    random,
  );
}

/** Letters of the word without spaces, in the order the learner must rebuild. */
export const lettersOf = (word: string) =>
  word.trim().replace(/\s+/g, "").split("");

export interface LetterTile {
  id: number;
  char: string;
}

/**
 * Shuffled letter tiles. The result never reads as the original word unless
 * every letter is the same (then no other order exists).
 */
export function scrambleLetters(
  word: string,
  random: Random = Math.random,
): LetterTile[] {
  const original = lettersOf(word).map((char, id) => ({ id, char }));
  const text = (tiles: LetterTile[]) => tiles.map((t) => t.char).join("");
  const target = text(original);
  if (new Set(target.toLocaleLowerCase("en")).size < 2) return original;
  for (let attempt = 0; attempt < 8; attempt++) {
    const tiles = shuffle(original, random);
    if (text(tiles) !== target) return tiles;
  }
  // Deterministic fallback: swap two positions holding different letters.
  const tiles = [...original];
  const i = 0;
  const j = tiles.findIndex(
    (t) =>
      t.char.toLocaleLowerCase("en") !== tiles[0].char.toLocaleLowerCase("en"),
  );
  [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  return tiles;
}

export const tilesText = (tiles: LetterTile[]) =>
  tiles.map((t) => t.char).join("");

export function isScrambleSolved(picked: LetterTile[], word: string) {
  return (
    picked.length === lettersOf(word).length &&
    normalizeAnswer(tilesText(picked)) ===
      normalizeAnswer(lettersOf(word).join(""))
  );
}

/**
 * "Điền khuyết": hides about half of the letters (never all, never none for
 * words of two or more letters). The only valid answer is the whole word.
 */
export function fillPattern(word: string, random: Random = Math.random) {
  const chars = word.trim().split("");
  const letterIdx = chars
    .map((c, i) => (/[^\s'’-]/.test(c) ? i : -1))
    .filter((i) => i >= 0);
  const hide = new Set<number>();
  if (letterIdx.length === 1) hide.add(letterIdx[0]);
  else if (letterIdx.length > 1) {
    const amount = Math.min(
      letterIdx.length - 1,
      Math.max(1, Math.ceil(letterIdx.length / 2)),
    );
    for (const i of shuffle(letterIdx, random).slice(0, amount)) hide.add(i);
  }
  return chars.map((c, i) => (hide.has(i) ? "_" : c)).join(" ");
}

/** Number of "thêm 1 chữ cái" hints available for a word. */
export const maxHints = (word: string) =>
  Math.max(1, lettersOf(word).length - 1);

/** Hint row such as "I _ _ _ _ _ E": first `revealed` letters visible. */
export function guessMask(word: string, revealed: number) {
  let shown = 0;
  return word
    .trim()
    .split("")
    .map((c) => {
      if (/\s/.test(c)) return " ";
      if (c === "-" || c === "'" || c === "’") return c;
      return shown++ < revealed ? c.toLocaleUpperCase("en") : "_";
    })
    .join(" ");
}

/** Full marks only when the word is right and no hint was used. */
export const guessCountsAsRemembered = (correct: boolean, hintsUsed: number) =>
  correct && hintsUsed === 0;

export type RoundKind = "choice" | "scramble" | "fill" | "cloze" | "guess";
export interface Round {
  /** Choice texts (English words) for recall and cloze. */
  options?: string[];
  tiles?: LetterTile[];
  pattern?: string;
  sentence?: string;
}

/** Everything a card needs for one question, built from the frozen deck. */
export function buildRound(
  mode: StudyMode,
  word: SavedWord,
  pool: SavedWord[],
  random: Random = Math.random,
): Round {
  switch (mode) {
    case "recall":
      return { options: wordChoices(word, pool, random) };
    case "cloze": {
      const sentence = clozeSentence(word) ?? "";
      return {
        sentence,
        options: wordChoices(word, pool, random, 4, word.exampleEn || ""),
      };
    }
    case "scramble":
      return { tiles: scrambleLetters(word.word, random) };
    case "fill":
      return { pattern: fillPattern(word.word, random) };
    default:
      return {};
  }
}

/* ---------- Ghép từ (tile matching) ---------- */

export const MATCH_PAIRS = 6;
export const MATCH_MIN_WORDS = 3;

export interface MatchTile {
  id: string;
  wordId: string;
  kind: "word" | "meaning";
  text: string;
}

export interface MatchState {
  tiles: MatchTile[];
  matched: string[];
  first: string | null;
  /** The two tiles of a wrong pair, shown until `clearMismatch`. */
  mismatch: [string, string] | null;
  combo: number;
  bestCombo: number;
  mistakes: number;
  won: boolean;
}

/** Short meaning for a tile ("a; b, c" -> "a"). */
export const shortMeaning = (meaning: string) =>
  meaning.split(/[;,]/)[0].trim() || meaning.trim();

export function initMatch(
  words: SavedWord[],
  random: Random = Math.random,
): MatchState | null {
  const seenWords = new Set<string>();
  const seenMeanings = new Set<string>();
  const usable = shuffle(words, random).filter((w) => {
    const key = wordKey(w.word);
    const meaning = shortMeaning(w.meaningVi).toLocaleLowerCase("vi");
    if (!key || !meaning || seenWords.has(key) || seenMeanings.has(meaning))
      return false;
    seenWords.add(key);
    seenMeanings.add(meaning);
    return true;
  });
  if (usable.length < MATCH_MIN_WORDS) return null;
  const tiles: MatchTile[] = [];
  for (const w of usable.slice(0, MATCH_PAIRS)) {
    tiles.push(
      { id: `${w.id}-en`, wordId: w.id, kind: "word", text: w.word.trim() },
      {
        id: `${w.id}-vi`,
        wordId: w.id,
        kind: "meaning",
        text: shortMeaning(w.meaningVi),
      },
    );
  }
  return {
    tiles: shuffle(tiles, random),
    matched: [],
    first: null,
    mismatch: null,
    combo: 0,
    bestCombo: 0,
    mistakes: 0,
    won: false,
  };
}

export type PickOutcome = "first" | "match" | "mismatch" | "ignored";

export function pickTile(
  state: MatchState,
  tileId: string,
): { state: MatchState; outcome: PickOutcome } {
  const tile = state.tiles.find((t) => t.id === tileId);
  if (
    !tile ||
    state.won ||
    state.mismatch ||
    state.matched.includes(tile.wordId) ||
    state.first === tile.id
  )
    return { state, outcome: "ignored" };
  if (!state.first)
    return { state: { ...state, first: tile.id }, outcome: "first" };
  const first = state.tiles.find((t) => t.id === state.first)!;
  if (first.wordId === tile.wordId && first.kind !== tile.kind) {
    const matched = [...state.matched, tile.wordId];
    const combo = state.combo + 1;
    return {
      outcome: "match",
      state: {
        ...state,
        matched,
        first: null,
        combo,
        bestCombo: Math.max(state.bestCombo, combo),
        won: matched.length * 2 >= state.tiles.length,
      },
    };
  }
  return {
    outcome: "mismatch",
    state: {
      ...state,
      first: null,
      mismatch: [first.id, tile.id],
      combo: 0,
      mistakes: state.mistakes + 1,
    },
  };
}

export const clearMismatch = (state: MatchState): MatchState =>
  state.mismatch ? { ...state, mismatch: null } : state;

export function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ---------- Thêm nhiều từ (bulk add) ---------- */

export const BULK_MAX_LINES = 20;

/** One word or phrase per line; trims, drops blanks and repeats, keeps order. */
export function parseBulkLines(text: string, max = BULK_MAX_LINES) {
  const seen = new Set<string>();
  const lines: string[] = [];
  let truncated = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/\s+/g, " ").slice(0, 100);
    const key = wordKey(line);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (lines.length >= max) {
      truncated = true;
      continue;
    }
    lines.push(line);
  }
  return { lines, truncated };
}
