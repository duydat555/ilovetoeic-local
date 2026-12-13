import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Notebook from "../src/app/vocabulary-notebook";
import type { SavedWord } from "../src/services/vocabulary";

let mockTopics: unknown[] = [];
const word = (id: string, topicId: string) =>
  ({
    id,
    word: id,
    meaningVi: `nghĩa ${id}`,
    remembered: false,
    phonetic: "",
    partOfSpeech: "",
    topicId,
    topicName: "x",
    exampleEn: "",
    exampleVi: "",
  }) as SavedWord;
jest.mock("../src/services/vocabulary", () => ({
  ...(jest.requireActual("../src/services/vocabulary") as object),
  getWords: async () => [word("a", "t1"), word("b", "t1"), word("c", "ai")],
}));
jest.mock("../src/services/vocabulary-topics", () => ({
  ...(jest.requireActual("../src/services/vocabulary-topics") as object),
  getTopics: async () => mockTopics,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    loading: false,
    error: null,
    allowed: () => true,
    refetch: jest.fn(),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: {
      push: jest.fn(),
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: () => true,
    },
    Stack: Object.assign(Noop, { Screen: Noop }),
    useLocalSearchParams: () => ({ view: "topics" }),
  };
});
const router = () =>
  (jest.requireMock("expo-router") as { router: Record<string, jest.Mock> })
    .router;
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Notebook />
    </QueryClientProvider>,
  );

beforeEach(() => {
  router().push.mockClear();
});

describe("Chủ đề cá nhân", () => {
  it("lists topics as cards with word counts and opens one", async () => {
    mockTopics = [
      {
        id: "t1",
        name: "Công sở",
        description: "Từ dùng ở văn phòng",
        icon: "briefcase",
        wordIds: ["a", "b"],
      },
    ];
    await show();
    expect(await screen.findByText("1 chủ đề của bạn")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Công sở\./ }));
    expect(router().push).toHaveBeenCalledWith({
      pathname: "/vocabulary-notebook",
      params: { topicId: "t1" },
    });
    await fireEvent.press(screen.getByRole("button", { name: "Tạo chủ đề" }));
    expect(router().push).toHaveBeenLastCalledWith("/vocabulary-topic");
    await fireEvent.press(
      screen.getByRole("button", { name: /^Thư viện từ vựng/ }),
    );
    expect(router().push).toHaveBeenLastCalledWith("/vocabulary-library");
  });
  it("invites the learner to create the first topic", async () => {
    mockTopics = [];
    await show();
    expect(
      await screen.findByText("Tạo chủ đề đầu tiên để sắp xếp từ của bạn."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tạo chủ đề" })).toBeTruthy();
  });
});
