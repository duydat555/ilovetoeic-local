import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";

type Call = [string, RequestInit | undefined];
const mockApi =
  jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
let mockParams: Record<string, string> = {};
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: RequestInit) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
  mediaUrl: (v: string) => v,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  featureForPath: () => null,
  useFeatureFlags: () => ({
    loading: false,
    error: null,
    allowed: () => true,
    refetch: jest.fn(),
  }),
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/dictionary",
    useLocalSearchParams: () => mockParams,
  };
});
jest.mock("expo-speech", () => ({ stop: jest.fn(), speak: jest.fn() }));
jest.mock("expo", () => ({
  ...(jest.requireActual("expo") as object),
  uuid: { v4: () => "new-id" },
}));

const { default: Dictionary } =
  require("../src/app/dictionary") as typeof import("../src/app/dictionary");
const { HtmlContent } =
  require("../src/components/html-content") as typeof import("../src/components/html-content");

const translation = {
  source_text: "invoice",
  translated_text: "hóa đơn",
  word_type: "vocabulary",
  phonetic: "/ˈɪnvɔɪs/",
  part_of_speech: "noun",
  definition_en: "a list of goods sent and the amount owed",
  examples: [
    { en: "Please pay the invoice.", vi: "Vui lòng thanh toán hóa đơn." },
    { en: "Second example.", vi: "Ví dụ hai." },
  ],
  synonyms: ["bill", "statement"],
};
const existing = {
  id: "w1",
  word: "Invoice",
  phonetic: "",
  part_of_speech: "",
  meaning_vi: "hoá đơn cũ",
  example_en: "",
  example_vi: "",
  topic_id: "custom-office",
  topic_name: "Công sở",
  remembered: 1,
  bookmarked: 1,
  personal_note: "Ghi nhớ khi đi làm",
  ai_source: "gemini",
  difficulty: "easy",
  synonyms: [],
  created_at: "2026-01-01T00:00:00",
};
const puts = () =>
  (mockApi.mock.calls as Call[]).filter(([, init]) => init?.method === "PUT");

function setup(vocabulary: unknown[], translate: unknown = translation) {
  mockApi.mockImplementation(async (path) => {
    if (path === "/translate") {
      if (translate instanceof Error) throw translate;
      return translate;
    }
    if (path === "/vocabulary") return { data: vocabulary };
    if (path.startsWith("/vocabulary/")) return { success: true };
    throw new Error(`unexpected ${path}`);
  });
}
const renderScreen = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: Infinity } },
        })
      }
    >
      <Dictionary />
    </QueryClientProvider>,
  );
async function lookUp(word: string) {
  await fireEvent.changeText(screen.getByLabelText("Từ hoặc cụm từ"), word);
  await fireEvent.press(screen.getByRole("button", { name: "Tra nghĩa" }));
  await screen.findByText("hóa đơn");
}

beforeEach(() => {
  mockApi.mockReset();
  mockParams = {};
});

it("saves a new lookup with phonetic, part of speech, definition, first example and synonyms", async () => {
  setup([]);
  await renderScreen();
  await lookUp("invoice");
  await fireEvent.press(screen.getByRole("button", { name: "Lưu vào sổ tay" }));
  expect(await screen.findByText("Đã lưu vào sổ tay.")).toBeTruthy();
  const [[path, init]] = puts();
  expect(path).toBe("/vocabulary/new-id");
  expect(JSON.parse(String(init?.body))).toMatchObject({
    id: "new-id",
    word: "invoice",
    phonetic: "/ˈɪnvɔɪs/",
    partOfSpeech: "noun",
    meaningVi: "hóa đơn",
    definitionEn: "a list of goods sent and the amount owed",
    exampleEn: "Please pay the invoice.",
    exampleVi: "Vui lòng thanh toán hóa đơn.",
    synonyms: ["bill", "statement"],
    aiSource: "gemini",
    topicId: "ai",
    topicName: "Từ đã tra bằng AI",
    remembered: false,
    bookmarked: true,
  });
});

it("updates an existing word under its own id and keeps remembered, note and topic", async () => {
  setup([existing]);
  await renderScreen();
  await lookUp("invoice");
  await fireEvent.press(screen.getByRole("button", { name: "Lưu vào sổ tay" }));
  await screen.findByText(/Từ này đã có trong sổ tay/);
  const [[path, init]] = puts();
  expect(path).toBe("/vocabulary/w1");
  const body = JSON.parse(String(init?.body));
  expect(body).toMatchObject({
    id: "w1",
    remembered: true,
    personalNote: "Ghi nhớ khi đi làm",
    topicId: "custom-office",
    topicName: "Công sở",
    difficulty: "easy",
    meaningVi: "hóa đơn",
    createdAt: "2026-01-01T00:00:00",
  });
  await fireEvent.press(
    screen.getByRole("button", { name: "Mở trong sổ tay" }),
  );
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/word",
    params: { id: "w1" },
  });
});

it("does not offer saving a proper noun", async () => {
  setup([], {
    ...translation,
    source_text: "Wilson",
    translated_text: "Tên riêng",
    word_type: "proper_noun",
    examples: [],
    synonyms: [],
  });
  await renderScreen();
  await fireEvent.changeText(screen.getByLabelText("Từ hoặc cụm từ"), "Wilson");
  await fireEvent.press(screen.getByRole("button", { name: "Tra nghĩa" }));
  expect(await screen.findByText(/tên riêng/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Lưu vào sổ tay" })).toBeNull();
  expect(puts()).toHaveLength(0);
});

it("shows the wait time when lookups are rate limited", async () => {
  setup(
    [],
    Object.assign(new Error("Vui lòng thử lại sau 42s."), { status: 429 }),
  );
  await renderScreen();
  await fireEvent.changeText(screen.getByLabelText("Từ hoặc cụm từ"), "x");
  await fireEvent.press(screen.getByRole("button", { name: "Tra nghĩa" }));
  expect(
    await screen.findByText(
      "Bạn đang tra hơi nhanh. Hãy đợi khoảng 42 giây rồi thử lại.",
    ),
  ).toBeTruthy();
});

it("lets the learner pick a word from a long-pressed passage and sends its sentence as context", async () => {
  await render(
    <HtmlContent html="<p>The invoice is late. Please call the vendor.</p>" />,
  );
  await fireEvent(
    screen.getByAccessibilityHint("Nhấn giữ để tra từ trong đoạn này"),
    "longPress",
  );
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/dictionary",
    params: { context: "The invoice is late. Please call the vendor." },
  });
  mockParams = { context: "The invoice is late. Please call the vendor." };
  setup([]);
  await renderScreen();
  await fireEvent.press(screen.getByRole("button", { name: "vendor" }));
  await waitFor(() =>
    expect(
      (mockApi.mock.calls as Call[]).find(([p]) => p === "/translate"),
    ).toBeTruthy(),
  );
  const [, init] = (mockApi.mock.calls as Call[]).find(
    ([p]) => p === "/translate",
  )!;
  expect(JSON.parse(String(init?.body))).toMatchObject({
    text: "vendor",
    context: "Please call the vendor.",
  });
});
