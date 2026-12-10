import { describe, expect, it } from "@jest/globals";
import {
  lookupWord,
  parseKeyVocabulary,
  parseQuestionEvidence,
  splitCitationTranslation,
  splitParaphrase,
} from "../src/features/question-extras";

describe("parseQuestionEvidence", () => {
  it("returns nothing without a Dẫn chứng marker", () => {
    expect(parseQuestionEvidence("Chỉ là giải thích.")).toBeUndefined();
    expect(parseQuestionEvidence(null)).toBeUndefined();
  });
  it("splits numbered citations and the paraphrase", () => {
    const e = parseQuestionEvidence(
      "<p>Dẫn chứng 1: \"We will meet\" (Chúng ta sẽ gặp)</p><p>Dẫn chứng 2: \"at noon\"</p>\nParaphrase: meet ⇒ get together",
    );
    expect(e?.citations).toEqual([
      { label: "Dẫn chứng 1", text: '"We will meet" (Chúng ta sẽ gặp)' },
      { label: "Dẫn chứng 2", text: '"at noon"' },
    ]);
    expect(e?.paraphrase).toBe("meet ⇒ get together");
  });
});

describe("splitCitationTranslation / splitParaphrase", () => {
  it("separates quote and translation", () => {
    expect(splitCitationTranslation('"Hello" (Xin chào)')).toEqual({
      quote: '"Hello"',
      translation: "Xin chào",
    });
    expect(splitCitationTranslation("plain").translation).toBeUndefined();
  });
  it("splits by arrow, Đáp án label or two lines", () => {
    expect(splitParaphrase("buy => purchase")).toEqual({
      source: "buy",
      equivalent: "purchase",
      separatorSymbol: "⇒",
    });
    expect(splitParaphrase("Bài đọc: a\nĐáp án: b")).toMatchObject({
      source: "a",
      equivalent: "b",
    });
    expect(splitParaphrase("one\ntwo")).toMatchObject({ source: "one" });
    expect(splitParaphrase("just a sentence")).toBeNull();
  });
});

describe("parseKeyVocabulary", () => {
  it("handles separators, pos markers and parentheses", () => {
    expect(
      parseKeyVocabulary(
        "promoted : được thăng chức\nkneel (v) quỳ; revenue growth (tăng trưởng)",
      ),
    ).toEqual([
      { word: "promoted", meaning: "được thăng chức" },
      { word: "kneel (v)", meaning: "quỳ" },
      { word: "revenue growth", meaning: "tăng trưởng" },
    ]);
  });
  it("handles JSON arrays and empty input", () => {
    expect(
      parseKeyVocabulary('[{"word":"a","meaning":"b"},"c"]'),
    ).toEqual([
      { word: "a", meaning: "b" },
      { word: "c", meaning: "" },
    ]);
    expect(parseKeyVocabulary("  ")).toEqual([]);
    expect(parseKeyVocabulary(undefined)).toEqual([]);
  });
  it("strips the part-of-speech marker for lookup", () => {
    expect(lookupWord("kneel (v)")).toBe("kneel");
    expect(lookupWord("revenue growth")).toBe("revenue growth");
  });
});
