import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockApi =
  jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  api: (path: string, init?: RequestInit) => mockApi(path, init),
  getApiToken: () => "tok",
  mediaUrl: (v?: string | null) => v || undefined,
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : "lỗi"),
}));
let mockUser: { id: string } | null = { id: "u1" };
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    loading: false,
    error: null,
    refetch: jest.fn(),
    allowed: () => true,
  }),
  featureForPath: () => undefined,
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async () => null,
  setItem: async () => undefined,
  removeItem: async () => undefined,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/listening",
    router: {
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: jest.fn(() => true),
      push: jest.fn(),
    },
  };
});
const router = () =>
  (
    jest.requireMock("expo-router") as {
      router: Record<string, jest.Mock>;
    }
  ).router;

const Screen = require("../src/app/listening").default as React.ComponentType;
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Screen />
    </QueryClientProvider>,
  );
const set = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Bài ${id}`,
  categoryName: "TOEIC",
  sentenceCount: 12,
  ...extra,
});
let pages = 1;
beforeEach(() => {
  mockUser = { id: "u1" };
  pages = 1;
  mockApi.mockReset();
  Object.values(router()).forEach((f) => f.mockClear());
  mockApi.mockImplementation(async (path) => {
    if (path.startsWith("/listening/summary"))
      return {
        todayDone: 5,
        dailyGoal: 20,
        streakDays: 3,
        week: [],
        counts: {},
        reviewCount: 0,
        resume: {
          setId: "r1",
          title: "Bài đang học",
          mode: "dictation",
          sentenceIndex: 4,
          total: 12,
          rate: 40,
          hasVideo: false,
          coverImage: null,
        },
      };
    if (path.startsWith("/listening/categories")) return { categories: [] };
    if (path.startsWith("/listening/mix"))
      return { sets: [set("mix1")] };
    if (path.startsWith("/listening/sets?"))
      return {
        sets: [set("a", { completionRate: 50 }), set("b")],
        totalPages: pages,
        total: 2,
      };
    return {};
  });
});

describe("Nghe & Shadowing", () => {
  it("shows today's goal, opens a lesson with the chosen skill, and resumes", async () => {
    await show();
    expect(await screen.findByText("Hôm nay: 5/20 câu")).toBeTruthy();
    await screen.findByText("Hôm nay: 5/20 câu");
    await fireEvent.press(screen.getAllByLabelText(/^Bài a\./).at(-1)!);
    expect(router().push).toHaveBeenCalledWith({
      pathname: "/listening-lesson",
      params: { id: "a", mode: "shadowing" },
    });
    await fireEvent.press(screen.getByLabelText("Nghe chép"));
    await fireEvent.press(screen.getAllByLabelText(/^Bài b\./).at(-1)!);
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/listening-lesson",
      params: { id: "b", mode: "dictation" },
    });
    await fireEvent.press(screen.getByLabelText(/^Bài đang học\./));
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/listening-lesson",
      params: { id: "r1", mode: "dictation", sentence: "4" },
    });
  });
  it("back button leaves the screen and notes button opens notes", async () => {
    await show();
    await fireEvent.press(await screen.findByText("Ghi chú của tôi"));
    expect(router().push).toHaveBeenCalledWith("/listening-notes");
    await fireEvent.press(screen.getByLabelText("Quay lại Luyện tập"));
    expect(router().back).toHaveBeenCalled();
  });
  it("searches after typing and pages through the list", async () => {
    pages = 3;
    await show();
    await fireEvent.changeText(
      await screen.findByLabelText("Tìm bài nghe"),
      "hotel",
    );
    await waitFor(() =>
      expect(
        mockApi.mock.calls.some(([p]) => String(p).includes("search=hotel")),
      ).toBe(true),
    );
    await fireEvent.press(await screen.findByText("Sau"));
    await waitFor(() =>
      expect(
        mockApi.mock.calls.some(([p]) => String(p).includes("page=2")),
      ).toBe(true),
    );
  });
  it("guests get a sign-in hint instead of progress", async () => {
    mockUser = null;
    await show();
    expect(
      await screen.findByText("Đăng nhập để lưu tiến độ và chuỗi ngày học."),
    ).toBeTruthy();
    expect(screen.queryByText("Ghi chú của tôi")).toBeNull();
  });
});
