import { jest, it, expect, beforeEach } from "@jest/globals";
import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import PracticeLevels from "../src/app/practice-levels";

const mockApi = jest.fn<(path: string) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  ...(jest.requireActual("../src/core/api") as object),
  api: (path: string) => mockApi(path),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1", name: "An" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: () => true,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/practice-levels",
}));

let recommendationFails = false;
beforeEach(() => {
  recommendationFails = false;
  jest.clearAllMocks();
  mockApi.mockImplementation(async (path) => {
    if (path === "/practice-by-level/summary")
      return {
        data: [
          { part: 1, level: 3, question_count: 0 },
          { part: 2, level: 3, question_count: 25 },
          { part: 5, level: 2, question_count: 10 },
        ],
      };
    if (path === "/practice-by-level/stats")
      return { parts: [{ part: 2, max_level: 3 }], average_level: 3 };
    if (path === "/study-attempts")
      return {
        data: [
          {
            id: "a1",
            userId: "u1",
            mode: "practice",
            part: 2,
            level: 3,
            totalQuestions: 25,
            answeredQuestions: 25,
            correctAnswers: 20,
            accuracyRate: 80.4,
            timeSpentSeconds: 1,
            answers: {},
            questionIds: [],
            metadata: { source: "level_practice" },
            completedAt: "2026-12-01T00:00:00Z",
          },
        ],
      };
    if (path === "/ai/recommendations") {
      if (recommendationFails) throw new Error("AI tắt");
      return {
        items: [],
        answered: 40,
        focus: {
          part: 5,
          level: 2,
          mastery: 0.42,
          answered: 40,
          reason: "Bạn hay sai ngữ pháp.",
        },
      };
    }
    if (path.startsWith("/wrong-questions"))
      return {
        data: [
          { questionId: "x", part: 2, level: 3, testId: "t", wrongCount: 1 },
        ],
      };
    return {};
  });
});

it("starts at Level 3, disables an empty set and shows passed / wrong counts", async () => {
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PracticeLevels />
    </QueryClientProvider>,
  );
  // Part 1 (first card) has no question at Level 3.
  const [empty] = await screen.findAllByRole("button", {
    name: "Chưa có câu hỏi",
  });
  expect(empty.props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText("Luyện Level 3")).toBeTruthy();
  expect(screen.getByText("3,0")).toBeTruthy();
  expect(screen.getByText("Đã đạt")).toBeTruthy();
  expect(screen.getByText(/80% đúng/)).toBeTruthy();
  await fireEvent.press(
    screen.getByRole("button", { name: "Thao tác khác Part 2" }),
  );
  await fireEvent.press(await screen.findByText("Luyện lại 1 câu sai"));
  await waitFor(() => expect(router.push).toHaveBeenCalled());
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/practice-runner",
    params: { part: 2, level: 3, wrongSource: "level" },
  });
});

const mountLevels = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PracticeLevels />
    </QueryClientProvider>,
  );

it("shows the AI suggestion and preselects its Part and Level", async () => {
  await mountLevels();
  expect(await screen.findByText("Part 5 · Level 2")).toBeTruthy();
  expect(screen.getByText("Bạn hay sai ngữ pháp.")).toBeTruthy();
  await fireEvent.press(screen.getByText("Luyện ngay"));
  expect(await screen.findByText("Luyện Level 2")).toBeTruthy();
});

it("hides the AI suggestion when it cannot load", async () => {
  recommendationFails = true;
  await mountLevels();
  await screen.findByText("Luyện Level 3");
  expect(screen.queryByText("Gợi ý cho bạn")).toBeNull();
});

it("has no search, notification or profile shortcuts in its header, only the back pill", async () => {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <PracticeLevels />
    </QueryClientProvider>,
  );
  expect(screen.getByLabelText(/Quay lại/)).toBeTruthy();
  expect(screen.queryByLabelText("Tìm nội dung học")).toBeNull();
  expect(screen.queryByLabelText("Hồ sơ của bạn")).toBeNull();
  expect(screen.queryByLabelText(/Thông báo/)).toBeNull();
});
