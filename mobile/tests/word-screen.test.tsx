import React from "react";
import { Alert } from "react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WordForm } from "../src/app/word";
import type { SavedWord } from "../src/services/vocabulary";

const mockSave = jest.fn<(w: SavedWord, nb: SavedWord[]) => Promise<unknown>>();
const mockTranslate = jest.fn<(w: string) => Promise<unknown>>();
let mockNotebook: SavedWord[] = [];
const mockApi = jest.fn<(p: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/services/vocabulary", () => ({
  ...(jest.requireActual("../src/services/vocabulary") as object),
  getWords: async () => mockNotebook,
  saveWord: (w: SavedWord, nb: SavedWord[]) => mockSave(w, nb),
  translateWord: (w: string) => mockTranslate(w),
}));
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  api: (p: string, init?: RequestInit) => mockApi(p, init),
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : "lỗi"),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/services/pronunciation", () => ({
  SPEECH_ERROR: { title: "x", message: "y" },
  playPronunciation: jest.fn(),
  stopPronunciation: jest.fn(),
  useAccent: () => ["US", jest.fn()],
}));
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn() },
}));

const base = (over: Partial<SavedWord> = {}): SavedWord =>
  ({
    id: "n1",
    word: "",
    meaningVi: "",
    phonetic: "",
    partOfSpeech: "",
    topicId: "ai",
    topicName: "Sổ tay",
    exampleEn: "",
    exampleVi: "",
    remembered: false,
    bookmarked: true,
    difficulty: "medium",
    aiSource: "local",
    ...over,
  }) as SavedWord;
const show = (initial: SavedWord, isNew = true) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <WordForm initial={initial} isNew={isNew} />
    </QueryClientProvider>,
  );
const saveBtn = () => screen.getByRole("button", { name: "Lưu từ vựng" });

beforeEach(() => {
  mockSave.mockReset();
  mockSave.mockResolvedValue({ word: base(), isDuplicate: false });
  mockTranslate.mockReset();
  mockApi.mockReset();
  mockApi.mockResolvedValue({});
  mockNotebook = [];
});

describe("Thêm từ mới", () => {
  it("keeps Lưu locked until there is a word and a meaning, and says what is missing", async () => {
    await show(base());
    expect(saveBtn().props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText("Từ tiếng Anh"), "budget");
    expect(
      screen.getByText("Nhập nghĩa tiếng Việt để lưu từ này."),
    ).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText("Nghĩa tiếng Việt"),
      "ngân sách",
    );
    await waitFor(() =>
      expect(saveBtn().props.accessibilityState.disabled).toBe(false),
    );
    expect(
      screen.queryByText("Nhập nghĩa tiếng Việt để lưu từ này."),
    ).toBeNull();
  });
  it("fills only the empty boxes from Tự điền", async () => {
    mockTranslate.mockResolvedValue({
      translatedText: "ngân sách (AI)",
      phonetic: "/bʌdʒɪt/",
      partOfSpeech: "noun",
      definitionEn: "a plan for money",
      examples: [{ en: "Stay in budget.", vi: "Giữ trong ngân sách." }],
      synonyms: [],
      word_type: "vocabulary",
    });
    await show(base({ word: "budget", meaningVi: "kinh phí" }));
    await fireEvent.press(screen.getByRole("button", { name: "Tự điền" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Phiên âm").props.value).toBe("/bʌdʒɪt/"),
    );
    expect(screen.getByLabelText("Nghĩa tiếng Việt").props.value).toBe(
      "kinh phí",
    );
    expect(screen.getByLabelText("Từ loại").props.value).toBe("noun");
    expect(screen.getByText(/Đã điền các ô còn trống/)).toBeTruthy();
  });
  it("refuses a proper noun with a clear message", async () => {
    mockTranslate.mockResolvedValue({
      translatedText: "",
      examples: [],
      synonyms: [],
      word_type: "proper_noun",
    });
    await show(base({ word: "Microsoft" }));
    await fireEvent.press(screen.getByRole("button", { name: "Tự điền" }));
    expect(await screen.findByText(/tên riêng/)).toBeTruthy();
  });
  it("warns when the word is already in the notebook and saves through saveWord", async () => {
    mockNotebook = [base({ id: "old", word: "Budget", meaningVi: "cũ" })];
    await show(base({ word: "budget", meaningVi: "ngân sách" }));
    expect(await screen.findByText(/Từ này đã có trong sổ tay/)).toBeTruthy();
    await fireEvent.press(saveBtn());
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave.mock.calls[0][0].meaningVi).toBe("ngân sách");
    expect(mockSave.mock.calls[0][1]).toHaveLength(1);
  });
  it("folds Ví dụ and Của riêng bạn, and opens them on demand", async () => {
    await show(base({ word: "budget", meaningVi: "x" }));
    const fold = (name: string) => screen.getByRole("button", { name });
    expect(screen.queryByLabelText("Ví dụ tiếng Anh")).toBeNull();
    expect(fold("Ví dụ").props.accessibilityState.expanded).toBe(false);
    await fireEvent.press(fold("Ví dụ"));
    expect(screen.getByLabelText("Ví dụ tiếng Anh")).toBeTruthy();
    expect(screen.queryByLabelText("Ghi chú")).toBeNull();
    await fireEvent.press(fold("Của riêng bạn"));
    expect(screen.getByLabelText("Ghi chú")).toBeTruthy();
  });
  it("opens Ví dụ by itself when the word already has an example", async () => {
    await show(
      base({ word: "budget", meaningVi: "x", exampleEn: "A budget." }),
    );
    expect(screen.getByLabelText("Ví dụ tiếng Anh").props.value).toBe(
      "A budget.",
    );
  });
});

describe("Chi tiết từ vựng", () => {
  it("does not offer Tự điền, locks the spelling and deletes after confirming", async () => {
    const alert = jest.spyOn(Alert, "alert");
    await show(
      base({ id: "w9", word: "budget", meaningVi: "ngân sách" }),
      false,
    );
    expect(screen.queryByRole("button", { name: "Tự điền" })).toBeNull();
    expect(screen.getByLabelText("Từ tiếng Anh").props.editable).toBe(false);
    await fireEvent.press(
      screen.getByRole("button", { name: "Xóa khỏi sổ tay" }),
    );
    const buttons = alert.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    buttons.find((b) => b.text === "Xóa từ")!.onPress!();
    await waitFor(() =>
      expect(mockApi).toHaveBeenCalledWith(
        "/vocabulary/w9",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});
