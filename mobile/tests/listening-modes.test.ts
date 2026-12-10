import { describe, expect, it } from "@jest/globals";
import {
  buildDictationTokens,
  buildMeaningOptions,
  buildWordOptions,
  completeBody,
  coverImageUrl,
  dictationAllCorrect,
  dictationScore,
  diffWords,
  getYouTubeId,
  isPlayableVideoFile,
  listenCheckScore,
  maskWord,
  parseLessonMode,
  pickTargetWord,
  positionBody,
  resetSentenceBody,
  resolveStartIndex,
  shadowErrorText,
  shouldSavePosition,
  transcribeScore,
  transcribeStats,
  youTubeWatchUrl,
} from "../../packages/shared/src/listening-modes";

const identity = <T>(items: T[]) => [...items];
const reverse = <T>(items: T[]) => [...items].reverse();

describe("Chép cả câu", () => {
  it("passes at 70% and scores max(1, round(ratio*10))", () => {
    const ref = "one two three four five six seven eight nine ten";
    const s = transcribeStats("one two three four five six seven eight", ref);
    expect(s).toEqual({ ratio: 0.8, matches: 8, total: 10 });
    expect(transcribeScore(s.ratio)).toBe(8);
    expect(transcribeScore(0.69)).toBeNull();
    expect(transcribeScore(0.7)).toBe(7);
    expect(transcribeScore(0.04 + 0.7)).toBe(7);
  });
  it("ignores case and punctuation, extra words lower the ratio", () => {
    expect(transcribeStats("HELLO, world!", "Hello world.").ratio).toBe(1);
    expect(transcribeStats("hello big world", "hello world").ratio).toBeCloseTo(
      2 / 3,
    );
  });
  it("diffs word by word", () => {
    expect(diffWords("I has a car", "I have a red car")).toEqual([
      { kind: "eq", word: "I" },
      { kind: "swap", typed: "has", word: "have" },
      { kind: "eq", word: "a" },
      { kind: "miss", word: "red" },
      { kind: "eq", word: "car" },
    ]);
  });
});

describe("Chọn nghĩa", () => {
  it("fills to 4 choices from other sentences and keeps the right one", () => {
    const opts = buildMeaningOptions(
      "Đúng",
      ["Sai 1"],
      ["Khác 1", "Khác 2", "Khác 3", "Đúng"],
      identity,
    );
    expect(opts).toEqual(["Đúng", "Sai 1", "Khác 1", "Khác 2"]);
  });
  it("gives 3 choices when only 2 wrong ones exist and shuffles", () => {
    const opts = buildMeaningOptions("Đúng", ["A", "B", " "], [], reverse);
    expect(opts).toEqual(["B", "A", "Đúng"]);
  });
});

describe("Chọn từ", () => {
  it("hides the stored word, else the longest word", () => {
    expect(pickTargetWord("We met the manager", ["met"])).toBe("met");
    expect(pickTargetWord("We met the manager", [])).toBe("manager");
    expect(maskWord("We met the Manager.", "manager")).toBe(
      "We met the _______.",
    );
  });
  it("offers at most 4 words with common distractors not in the sentence", () => {
    const opts = buildWordOptions(
      "schedule",
      "Check the schedule today",
      ["schedule"],
      identity,
    );
    expect(opts).toEqual(["schedule", "contract", "colleagues", "procedure"]);
    expect(
      buildWordOptions("a", "a", ["a", "b", "c", "d", "e"], identity),
    ).toHaveLength(4);
  });
});

describe("Nghe chép", () => {
  it("makes blanks from wordsToFill, else the first word", () => {
    const t = buildDictationTokens("The meeting starts, at noon.", [
      "meeting",
      "noon",
    ]);
    const blanks = t.filter((x) => x.isTarget);
    expect(blanks.map((b) => [b.clean, b.blank, b.suffix])).toEqual([
      ["meeting", 0, ""],
      ["noon", 1, "."],
    ]);
    expect(dictationAllCorrect(t, { 0: "Meeting", 1: "noon" })).toBe(true);
    expect(dictationAllCorrect(t, { 0: "meting", 1: "noon" })).toBe(false);
    const fallback = buildDictationTokens("Hello there", []);
    expect(fallback.filter((x) => x.isTarget).map((x) => x.clean)).toEqual([
      "hello",
    ]);
  });
  it("scores 10 minus hints, never below 1", () => {
    expect(dictationScore(0)).toBe(10);
    expect(dictationScore(1)).toBe(9);
    expect(dictationScore(30)).toBe(1);
  });
});

it("Nghe check scores max(3, 10 - min(7, hints))", () => {
  expect(listenCheckScore(0)).toBe(10);
  expect(listenCheckScore(2)).toBe(8);
  expect(listenCheckScore(12)).toBe(3);
});

describe("lesson flow", () => {
  it("parses modes and resume index", () => {
    expect(parseLessonMode("copy")).toBe("transcribe");
    expect(parseLessonMode("bogus")).toBe("dictation");
    expect(resolveStartIndex(5, "9", 1)).toBe(4);
    expect(resolveStartIndex(5, undefined, 2)).toBe(2);
    expect(shouldSavePosition("watch", 2, 1)).toBe(false);
    expect(shouldSavePosition("dictation", 2, 2)).toBe(false);
    expect(shouldSavePosition("dictation", 3, 2)).toBe(true);
  });
  it("builds server ProgressUpdateRequest bodies", () => {
    expect(positionBody("s1", "watch", 3)).toEqual({
      set_id: "s1",
      mode: "dictation",
      sentence_index: 3,
      completed: false,
      score: 0,
    });
    expect(completeBody("s1", "transcribe", "x", 1, 8, 0)).toEqual({
      set_id: "s1",
      mode: "transcribe",
      sentence_id: "x",
      sentence_index: 1,
      completed: true,
      score: 8,
      hint_count: 0,
    });
    expect(resetSentenceBody("s1", "dictation", "x", 1).reset).toBe(true);
  });
});

describe("media", () => {
  it("reads YouTube ids and builds links", () => {
    expect(getYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ",
    );
    expect(getYouTubeId("https://youtu.be/dQw4w9WgXcQ?t=3")).toBe(
      "dQw4w9WgXcQ",
    );
    expect(getYouTubeId("/media/clip.mp4")).toBeNull();
    expect(youTubeWatchUrl("dQw4w9WgXcQ", 12.7)).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s",
    );
    expect(coverImageUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
  });
  it("detects video files", () => {
    expect(isPlayableVideoFile("/uploads/a.MP4?x=1")).toBe(true);
    expect(isPlayableVideoFile("https://example.test/page")).toBe(false);
  });
  it("maps shadowing error codes to learner text", () => {
    expect(shadowErrorText("feature_off")).toMatch(/chưa được bật/);
    expect(shadowErrorText("nope")).toMatch(/thử lại/);
  });
});
