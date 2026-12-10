import { describe, expect, it } from "@jest/globals";
import {
  buildRound,
  chunk,
  clearMismatch,
  clozeSentence,
  eligibleForMode,
  exampleContainsWord,
  fillPattern,
  formatClock,
  guessCountsAsRemembered,
  guessMask,
  initMatch,
  isScrambleSolved,
  maxHints,
  parseBulkLines,
  pickTile,
  prepareModeDeck,
  scrambleLetters,
  shuffle,
  tilesText,
  wordChoices,
  type MatchState,
} from "../src/features/vocabulary-games";
import type { SavedWord } from "../src/services/vocabulary";

const word = (
  w: string,
  meaningVi = `nghĩa ${w}`,
  exampleEn = "",
  remembered = false,
): SavedWord => ({
  id: w,
  word: w,
  meaningVi,
  exampleEn,
  remembered,
  phonetic: "",
  partOfSpeech: "",
  topicId: "ai",
  topicName: "Sổ tay",
  exampleVi: "",
});
/** Deterministic pseudo-random source. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

describe("scramble", () => {
  it("never returns the solved order across many seeds", () => {
    for (const w of ["invoice", "ab", "aab", "annual report", "to"])
      for (let seed = 1; seed <= 200; seed++) {
        const tiles = scrambleLetters(w, seeded(seed));
        expect(tilesText(tiles)).not.toBe(w.replace(/\s+/g, ""));
        expect([...tilesText(tiles)].sort()).toEqual(
          [...w.replace(/\s+/g, "")].sort(),
        );
      }
  });
  it("falls back to a swap when the shuffle keeps returning the original", () => {
    const tiles = scrambleLetters("abc", () => 0.999999);
    expect(tilesText(tiles)).not.toBe("abc");
  });
  it("returns the only possible order when all letters are equal", () => {
    expect(tilesText(scrambleLetters("aaa", seeded(1)))).toBe("aaa");
  });
  it("checks the rebuilt word", () => {
    const tiles = scrambleLetters("deal", seeded(3));
    const solved = ["d", "e", "a", "l"].map((c) =>
      tiles.find((t) => t.char === c)!,
    );
    expect(isScrambleSolved(solved, "deal")).toBe(true);
    expect(isScrambleSolved([...solved].reverse(), "deal")).toBe(false);
    expect(isScrambleSolved(solved.slice(0, 3), "deal")).toBe(false);
  });
});

describe("fill", () => {
  it("hides some but never all letters and keeps the answer single", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const pattern = fillPattern("invoice", seeded(seed));
      const cells = pattern.split(" ");
      expect(cells).toHaveLength(7);
      const hidden = cells.filter((c) => c === "_").length;
      expect(hidden).toBeGreaterThanOrEqual(1);
      expect(hidden).toBeLessThan(7);
      cells.forEach((c, i) => {
        if (c !== "_") expect(c).toBe("invoice"[i]);
      });
    }
  });
  it("hides the only letter of a one-letter word", () => {
    expect(fillPattern("a", () => 0)).toBe("_");
  });
});

describe("cloze", () => {
  const w = word(
    "invoice",
    "hóa đơn",
    "Please send the invoice today. The Invoice is late.",
  );
  it("blanks every whole-word occurrence", () => {
    expect(clozeSentence(w)).toBe(
      "Please send the _____ today. The _____ is late.",
    );
  });
  it("is only eligible when the example contains the word as a whole word", () => {
    expect(exampleContainsWord(w)).toBe(true);
    expect(
      exampleContainsWord(word("art", "nghệ thuật", "He is a smart man.")),
    ).toBe(false);
    expect(exampleContainsWord(word("cat", "mèo", ""))).toBe(false);
    expect(clozeSentence(word("cat", "mèo", "A dog."))).toBeNull();
    expect(eligibleForMode("cloze", word("x", "y", "no match"))).toBe(false);
    expect(eligibleForMode("typing", word("x", "y", "no match"))).toBe(true);
  });
  it("does not offer a distractor that is already visible in the sentence", () => {
    const pool = [
      w,
      word("today", "hôm nay"),
      word("budget", "ngân sách"),
      word("memo", "ghi nhớ"),
      word("audit", "kiểm toán"),
    ];
    const round = buildRound("cloze", w, pool, seeded(5));
    expect(round.options).toContain("invoice");
    expect(round.options).not.toContain("today");
    expect(new Set(round.options).size).toBe(round.options!.length);
  });
});

describe("choices", () => {
  it("returns distinct words including exactly one correct answer", () => {
    const a = word("a");
    const pool = [a, word("b"), word("B"), word("c"), word("d"), word("e")];
    for (let seed = 1; seed < 30; seed++) {
      const options = wordChoices(a, pool, seeded(seed));
      expect(options).toHaveLength(4);
      expect(options.filter((o) => o === "a")).toHaveLength(1);
      expect(new Set(options.map((o) => o.toLowerCase())).size).toBe(4);
    }
  });
});

describe("guess", () => {
  it("reveals leading letters and caps the hints", () => {
    expect(guessMask("invoice", 0)).toBe("_ _ _ _ _ _ _");
    expect(guessMask("invoice", 2)).toBe("I N _ _ _ _ _");
    expect(maxHints("invoice")).toBe(6);
    expect(maxHints("a")).toBe(1);
  });
  it("gives full marks only without hints", () => {
    expect(guessCountsAsRemembered(true, 0)).toBe(true);
    expect(guessCountsAsRemembered(true, 1)).toBe(false);
    expect(guessCountsAsRemembered(false, 0)).toBe(false);
  });
});

describe("deck", () => {
  it("builds a fixed deck of eligible words only", () => {
    const words = [
      word("a", "một", "a b a"),
      word("b", "hai", "no"),
      word("c", "ba", "c is here", true),
    ];
    const deck = prepareModeDeck(words, "cloze", 0, false, () => 0);
    expect(deck.map((w) => w.id).sort()).toEqual(["a", "c"]);
    expect(
      prepareModeDeck(words, "cloze", 0, true, () => 0).map((w) => w.id),
    ).toEqual(["a"]);
    expect(prepareModeDeck(words, "typing", 2, false, () => 0)).toHaveLength(2);
  });
  it("shuffles without mutating and chunks", () => {
    const src = [1, 2, 3, 4];
    expect(shuffle(src, () => 0)).not.toBe(src);
    expect(src).toEqual([1, 2, 3, 4]);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 2)).toEqual([]);
  });
});

describe("match", () => {
  const words = Array.from({ length: 8 }, (_, i) =>
    word(`w${i}`, `m${i}; khác`),
  );
  const tileFor = (s: MatchState, wordId: string, kind: "word" | "meaning") =>
    s.tiles.find((t) => t.wordId === wordId && t.kind === kind)!.id;

  it("needs at least three usable words", () => {
    expect(initMatch(words.slice(0, 2))).toBeNull();
    expect(
      initMatch([
        word("a", "x"),
        word("b", "x"),
        word("c", "x"),
        word("d", "y"),
      ]),
    ).toBeNull();
    expect(initMatch(words.slice(0, 3))!.tiles).toHaveLength(6);
  });
  it("uses six pairs, a short meaning, and ends after six matches", () => {
    let s = initMatch(words, seeded(2))!;
    expect(s.tiles).toHaveLength(12);
    expect(s.tiles.find((t) => t.kind === "meaning")!.text).not.toContain(";");
    const ids = [...new Set(s.tiles.map((t) => t.wordId))];
    ids.forEach((id, i) => {
      s = pickTile(s, tileFor(s, id, "word")).state;
      const r = pickTile(s, tileFor(s, id, "meaning"));
      expect(r.outcome).toBe("match");
      s = r.state;
      expect(s.won).toBe(i === ids.length - 1);
    });
    expect(s.matched).toHaveLength(6);
    expect(s.bestCombo).toBe(6);
    expect(pickTile(s, s.tiles[0].id).outcome).toBe("ignored");
  });
  it("resets the combo on a wrong pair and blocks input until it is cleared", () => {
    let s = initMatch(words, seeded(4))!;
    const [a, b] = [...new Set(s.tiles.map((t) => t.wordId))];
    s = pickTile(s, tileFor(s, a, "word")).state;
    s = pickTile(s, tileFor(s, a, "meaning")).state;
    expect(s.combo).toBe(1);
    s = pickTile(s, tileFor(s, b, "word")).state;
    const bad = pickTile(
      s,
      tileFor(
        s,
        a === b
          ? b
          : s.tiles.find(
              (t) => !s.matched.includes(t.wordId) && t.wordId !== b,
            )!.wordId,
        "meaning",
      ),
    );
    expect(bad.outcome).toBe("mismatch");
    s = bad.state;
    expect(s.combo).toBe(0);
    expect(s.bestCombo).toBe(1);
    expect(s.mistakes).toBe(1);
    expect(pickTile(s, s.tiles[0].id).outcome).toBe("ignored");
    s = clearMismatch(s);
    expect(s.mismatch).toBeNull();
  });
  it("ignores the same tile twice and two tiles of one kind never match", () => {
    let s = initMatch(words, seeded(9))!;
    const first = s.tiles.find((t) => t.kind === "word")!;
    s = pickTile(s, first.id).state;
    expect(pickTile(s, first.id).outcome).toBe("ignored");
    const other = s.tiles.find((t) => t.kind === "word" && t.id !== first.id)!;
    expect(pickTile(s, other.id).outcome).toBe("mismatch");
  });
  it("formats the clock", () => {
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(-3)).toBe("0:00");
  });
});

describe("bulk lines", () => {
  it("trims, drops blanks and repeats, and caps at 20", () => {
    const text = [
      "  invoice ",
      "",
      "Invoice",
      "annual   report",
      ...Array.from({ length: 30 }, (_, i) => `w${i}`),
    ].join("\n");
    const { lines, truncated } = parseBulkLines(text);
    expect(lines[0]).toBe("invoice");
    expect(lines[1]).toBe("annual report");
    expect(lines).toHaveLength(20);
    expect(truncated).toBe(true);
    expect(parseBulkLines("a\r\nb").lines).toEqual(["a", "b"]);
    expect(parseBulkLines("   \n").lines).toEqual([]);
  });
});
