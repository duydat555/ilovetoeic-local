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
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/listening-notes",
    router: { back: jest.fn(), push: (...a: unknown[]) => mockPush(...a) },
  };
});

const Screen = require("../src/app/listening-notes")
  .default as React.ComponentType;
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
const set = (id: string, noteCount: number) => ({
  id,
  title: `Bài ${id}`,
  categoryName: "TOEIC",
  sentenceCount: 5,
  noteCount,
});

beforeEach(() => {
  mockUser = { id: "u1" };
  mockPush.mockClear();
  mockApi.mockReset();
});

describe("Ghi chú của tôi", () => {
  it("lists notes of lessons that have notes and opens the lesson at the sentence", async () => {
    mockApi.mockImplementation(async (path) => {
      if (path.startsWith("/listening/sets?"))
        return { sets: [set("a", 2), set("b", 0)], totalPages: 1, total: 2 };
      if (path === "/listening/sets/a/notes")
        return {
          notes: [
            {
              id: "n1",
              sentenceId: "s9",
              word: "invoice",
              note: "hóa đơn",
              createdAt: "",
            },
          ],
        };
      throw new Error("unexpected " + path);
    });
    await show();
    expect(await screen.findByText("Bài a")).toBeTruthy();
    expect(screen.queryByText("Bài b")).toBeNull();
    await fireEvent.press(
      await screen.findByRole("button", { name: "invoice: hóa đơn" }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/listening-lesson",
      params: { id: "a", mode: "watch", sentenceId: "s9" },
    });
    const listCall = mockApi.mock.calls.find(([p]) =>
      p.startsWith("/listening/sets?"),
    );
    expect(listCall?.[0]).toContain("sort=recent");
    expect(listCall?.[0]).toContain("page_size=100");
  });
  it("shows an empty state when there are no notes", async () => {
    mockApi.mockResolvedValue({ sets: [set("a", 0)], totalPages: 1, total: 1 });
    await show();
    expect(await screen.findByText(/chưa có ghi chú nào/)).toBeTruthy();
  });
  it("keeps looking in later pages, then stops after the notes sets are found", async () => {
    mockApi.mockImplementation(async (path) => {
      if (path.includes("page=1&"))
        return { sets: [set("a", 0)], totalPages: 2, total: 2 };
      if (path.includes("page=2&"))
        return { sets: [set("b", 1)], totalPages: 2, total: 2 };
      return { notes: [] };
    });
    await show();
    expect(await screen.findByText("Bài b")).toBeTruthy();
    await waitFor(() =>
      expect(
        mockApi.mock.calls.filter(([p]) => p.startsWith("/listening/sets?")),
      ).toHaveLength(2),
    );
  });
});
