import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SavedWord } from "../src/services/vocabulary";

type Call = [string, RequestInit | undefined];
const mockApi =
  jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: RequestInit) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
  mediaUrl: (v: string) => v,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" }, ready: true }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
jest.mock("expo-speech", () => ({ stop: jest.fn(), speak: jest.fn() }));
const { Deck } =
  require("../src/app/flashcards") as typeof import("../src/app/flashcards");
const { systemDeck } =
  require("../src/services/systemVocabulary") as typeof import("../src/services/systemVocabulary");

const systemWord = {
  id: "sys-1",
  word: "invoice",
  meaningVi: "hóa đơn",
  phonetic: "/ˈɪnvɔɪs/",
  partOfSpeech: "noun",
  exampleEn: "",
  exampleVi: "",
  topicId: "sys-topic",
  topicName: "Kế toán",
  audioUrl: "https://cdn.test/invoice.mp3",
  audioUk: "",
  remembered: false,
  bookmarked: false,
};
const renderDeck = (notebook: SavedWord[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Deck
        pool={systemDeck([systemWord])}
        notebook={notebook}
        count={0}
        reviewOnly={false}
      />
    </QueryClientProvider>,
  );
const lastPut = () =>
  (mockApi.mock.calls as Call[]).filter(([, i]) => i?.method === "PUT").at(-1);

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockResolvedValue({ success: true });
});

it("saves a system topic card with PUT /vocabulary/{systemWordId}", async () => {
  await renderDeck([]);
  await fireEvent.press(screen.getByRole("button", { name: "Xem nghĩa" }));
  await fireEvent.press(screen.getByRole("button", { name: "Đã nhớ" }));
  await screen.findByText("Bạn đã ôn hết lượt này!");
  const [path, init] = lastPut()!;
  expect(path).toBe("/vocabulary/sys-1");
  const body = JSON.parse(String(init?.body));
  expect(body).toMatchObject({
    id: "sys-1",
    word: "invoice",
    remembered: true,
    topicId: "sys-topic",
    topicName: "Kế toán",
    aiSource: "gemini",
  });
  expect(body.audioUrl).toBeUndefined();
});

it("updates the learner's own word when the system word is already in the notebook", async () => {
  await renderDeck([
    {
      id: "w9",
      word: "Invoice",
      meaningVi: "hóa đơn của tôi",
      phonetic: "",
      partOfSpeech: "",
      exampleEn: "",
      exampleVi: "",
      topicId: "custom-office",
      topicName: "Công sở",
      personalNote: "ghi chú",
      remembered: false,
      bookmarked: true,
    },
  ]);
  await fireEvent.press(screen.getByRole("button", { name: "Xem nghĩa" }));
  await fireEvent.press(screen.getByRole("button", { name: "Đã nhớ" }));
  await waitFor(() => expect(lastPut()).toBeTruthy());
  const [path, init] = lastPut()!;
  expect(path).toBe("/vocabulary/w9");
  expect(JSON.parse(String(init?.body))).toMatchObject({
    id: "w9",
    remembered: true,
    personalNote: "ghi chú",
    topicId: "custom-office",
    meaningVi: "hóa đơn của tôi",
  });
});
