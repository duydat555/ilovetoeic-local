import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BulkAddForm } from "../src/app/vocabulary-bulk-add";
import type { SavedWord } from "../src/services/vocabulary";

const mockTranslate = jest.fn<(text: string) => Promise<unknown>>();
const mockSaveBatch = jest.fn<(words: SavedWord[]) => Promise<unknown>>();
jest.mock("../src/services/vocabulary", () => {
  const actual = jest.requireActual(
    "../src/services/vocabulary",
  ) as typeof import("../src/services/vocabulary");
  return {
    ...actual,
    translateWord: (t: string) => mockTranslate(t),
    saveWordsBatch: (w: SavedWord[]) => mockSaveBatch(w),
  };
});
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" } }),
}));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
let mockN = 0;
jest.mock("expo", () => ({
  ...(jest.requireActual("expo") as object),
  uuid: { v4: () => `id-${++mockN}` },
}));

const tr = (text: string, vi = `nghĩa ${text}`) => ({
  sourceText: text,
  translatedText: vi,
  phonetic: "",
  partOfSpeech: "",
  definitionEn: "",
  examples: [],
  synonyms: [],
  word_type: "vocabulary",
});
const existing: SavedWord = {
  id: "have",
  word: "budget",
  meaningVi: "ngân sách",
  remembered: true,
  phonetic: "",
  partOfSpeech: "",
  topicId: "ai",
  topicName: "Sổ tay",
  exampleEn: "",
  exampleVi: "",
};
const topics = [
  { id: "t1", name: "Công sở", icon: "x", description: "", wordIds: [] },
];
const view = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BulkAddForm notebook={[existing]} topics={topics} />
    </QueryClientProvider>,
  );
beforeEach(() => {
  mockN = 0;
  mockTranslate.mockReset();
  mockSaveBatch.mockReset();
});

it("translates each line, keeps a failed line editable, skips duplicates and saves the rest in the chosen topic", async () => {
  mockTranslate.mockImplementation(async (text) => {
    if (text === "oops") throw new Error("Mất kết nối");
    return tr(text);
  });
  mockSaveBatch.mockResolvedValue({});
  await view();
  await fireEvent.changeText(
    screen.getByLabelText("Danh sách từ"),
    "invoice\nBudget\noops",
  );
  await fireEvent.press(screen.getByRole("button", { name: /^Chủ đề: / }));
  await fireEvent.press(await screen.findByRole("button", { name: "Công sở" }));
  await fireEvent.press(screen.getByRole("button", { name: "Dịch các từ" }));
  expect(await screen.findByText("Mất kết nối")).toBeTruthy();
  expect(screen.getByText(/đã có trong sổ tay/)).toBeTruthy();
  // The failed line is editable and retried.
  mockTranslate.mockResolvedValueOnce(tr("ticket"));
  await fireEvent.changeText(screen.getByLabelText('Sửa từ "oops"'), "ticket");
  await fireEvent.press(screen.getByRole("button", { name: "Dịch lại" }));
  await screen.findByText("nghĩa ticket");
  await fireEvent.press(
    screen.getByRole("button", { name: "Lưu 2 từ vào sổ tay" }),
  );
  await waitFor(() => expect(mockSaveBatch).toHaveBeenCalledTimes(1));
  const saved = mockSaveBatch.mock.calls[0][0];
  expect(saved.map((w) => w.word)).toEqual(["invoice", "ticket"]);
  expect(saved.every((w) => w.topicId === "t1")).toBe(true);
  expect(await screen.findByText("Đã lưu 2 từ vào sổ tay")).toBeTruthy();
});

it("keeps the drafts when saving fails and retries", async () => {
  mockTranslate.mockImplementation(async (text) => tr(text));
  mockSaveBatch
    .mockRejectedValueOnce(new Error("Mất kết nối"))
    .mockResolvedValueOnce({});
  await view();
  await fireEvent.changeText(
    screen.getByLabelText("Danh sách từ"),
    "alpha\nbeta",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Dịch các từ" }));
  const save = await screen.findByRole("button", {
    name: "Lưu 2 từ vào sổ tay",
  });
  await fireEvent.press(save);
  expect(
    await screen.findByText(/Các từ chưa lưu vẫn được giữ lại/),
  ).toBeTruthy();
  expect(screen.getByText("alpha")).toBeTruthy();
  await fireEvent.press(
    screen.getByRole("button", { name: "Lưu 2 từ vào sổ tay" }),
  );
  expect(await screen.findByText("Đã lưu 2 từ vào sổ tay")).toBeTruthy();
  expect(mockSaveBatch).toHaveBeenCalledTimes(2);
});

it("uses only the first 20 pasted lines and says so", async () => {
  mockTranslate.mockImplementation(async (text) => tr(text));
  await view();
  await fireEvent.changeText(
    screen.getByLabelText("Danh sách từ"),
    Array.from({ length: 25 }, (_, i) => `word${i}`).join("\n"),
  );
  expect(
    screen.getByText(/20 dòng hợp lệ\. Chỉ 20 dòng đầu được dùng/),
  ).toBeTruthy();
});
