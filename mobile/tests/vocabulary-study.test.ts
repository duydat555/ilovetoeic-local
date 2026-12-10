import { expect, it } from "@jest/globals";
import {
  prepareDeck,
  normalizeAnswer,
  meaningChoices,
} from "../src/features/vocabulary-study";
import { prepareModeDeck } from "../src/features/vocabulary-games";
import { topicWords } from "../src/services/vocabulary-topics";
import type { SavedWord } from "../src/services/vocabulary";
const word = (id: string, remembered = false, meaningVi = id): SavedWord => ({
  id,
  word: id,
  meaningVi,
  remembered,
  phonetic: "",
  partOfSpeech: "",
  topicId: "ai",
  topicName: "Sổ tay",
  exampleEn: "",
  exampleVi: "",
});
it("filters review words, limits and shuffles without changing the source array", () => {
  const source = [
    word("a"),
    word("b", true),
    word("c"),
    word("a"),
    word("empty", false, ""),
  ];
  const before = source.map((w) => w.id);
  const deck = prepareDeck(source, 1, true, () => 0);
  expect(deck.map((w) => w.id)).toEqual(["c"]);
  expect(source.map((w) => w.id)).toEqual(before);
  expect(prepareDeck(source, 0, true, () => 0).map((w) => w.id)).toEqual([
    "c",
    "a",
  ]);
});
it("builds unique meanings including the correct answer", () => {
  const a = word("a", false, "một");
  const options = meaningChoices(
    a,
    [a, word("b", false, "hai"), word("c", false, "hai")],
    () => 0,
  );
  expect(new Set(options).size).toBe(2);
  expect(options).toContain("một");
});
it("normalizes case and spaces without accepting different spelling", () => {
  expect(normalizeAnswer("  Annual   Report ")).toBe("annual report");
  expect(normalizeAnswer("anual")).not.toBe(normalizeAnswer("annual"));
});
it("combines explicit topic membership and original source without duplicates", () => {
  const words = [word("a"), { ...word("b"), topicId: "custom-1" }, word("c")];
  expect(
    topicWords(
      {
        id: "custom-1",
        name: "Topic",
        description: "",
        icon: "book",
        wordIds: ["a", "a", "b", "missing"],
      },
      words,
    ).map((w) => w.id),
  ).toEqual(["a", "b"]);
});

it("accepts the new study modes and keeps the deck fixed per mode", () => {
  const words = [{ ...word("a"), exampleEn: "an a here" }, word("b")];
  expect(
    prepareModeDeck(words, "cloze", 0, false, () => 0).map((w) => w.id),
  ).toEqual(["a"]);
  expect(prepareModeDeck(words, "scramble", 0, false, () => 0)).toHaveLength(2);
});
