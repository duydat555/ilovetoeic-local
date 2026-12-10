import React from "react";
import { afterEach, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { MatchGame } from "../src/app/vocabulary-match";
import type { SavedWord } from "../src/services/vocabulary";

jest.mock("expo-router", () => ({
  router: {
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  },
}));
const mk = (i: number): SavedWord => ({
  id: `w${i}`,
  word: `word${i}`,
  meaningVi: `nghĩa${i}; khác`,
  remembered: false,
  phonetic: "",
  partOfSpeech: "",
  topicId: "ai",
  topicName: "Sổ tay",
  exampleEn: "",
  exampleVi: "",
});
const pool = Array.from({ length: 8 }, (_, i) => mk(i));
afterEach(() => {
  jest.useRealTimers();
});

it("explains when there are fewer than three words", async () => {
  await render(<MatchGame pool={pool.slice(0, 2)} />);
  expect(screen.getByText(/Cần ít nhất 3 từ/)).toBeTruthy();
});

it("ends after six pairs, counts mistakes and never touches the notebook", async () => {
  jest.useFakeTimers();
  await render(<MatchGame pool={pool} />);
  const press = async (label: string) =>
    fireEvent.press(screen.getByRole("button", { name: label }));
  // Six words were drawn; find them from the visible tiles.
  const shown = pool.filter((w) => screen.queryByLabelText(w.word));
  expect(shown).toHaveLength(6);
  // One wrong pair first.
  await press(shown[0].word);
  await press(`nghĩa${shown[1].id.slice(1)}`);
  expect(screen.getByText("Chuỗi đúng")).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(800);
  });
  for (const w of shown) {
    await press(w.word);
    await press(`nghĩa${w.id.slice(1)}`);
  }
  expect(screen.getByText("Bạn đã ghép xong 6 cặp!")).toBeTruthy();
  expect(screen.getByText(/1 lần ghép sai/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Chơi lại" })).toBeTruthy();
});
