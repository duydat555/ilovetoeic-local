import { jest, it, expect } from "@jest/globals";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import TestSetup from "../src/app/test-setup";
const mockSource = jest.fn<() => Promise<unknown[]>>();
let mockUser: { id: string } | null = { id: "u1" };
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser, ready: true }),
}));
jest.mock("../src/features/practice", () => ({
  testQuestions: () => mockSource(),
}));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({
    testId: "ets-local",
    title: "Bài kiểm tra",
    mode: "exam",
  }),
}));
const mount = async () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: Infinity } },
        })
      }
    >
      <TestSetup />
    </QueryClientProvider>,
  );
it("keeps start disabled until a scope is chosen, then opens Reading only", async () => {
  mockSource.mockResolvedValueOnce([
    { id: "q1", part: 1 },
    { id: "q5", part: 5 },
    { id: "q7", part: 7 },
  ]);
  await mount();
  const start = await screen.findByRole("button", { name: "Bắt đầu thi" });
  expect(start.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByText("Chỉ Reading"));
  await fireEvent.press(start);
  expect(router.replace).toHaveBeenCalledWith({
    pathname: "/exam",
    params: { testId: "ets-local", title: "Bài kiểm tra", parts: "5,6,7" },
  });
});
it("asks a guest to sign in before an exam and allows a single Part", async () => {
  mockUser = null;
  mockSource.mockResolvedValueOnce([{ id: "q5", part: 5 }]);
  await mount();
  await fireEvent.press(await screen.findByText("Part 5"));
  expect(screen.queryByRole("button", { name: "Bắt đầu thi" })).toBeNull();
  await fireEvent.press(screen.getByText("Đăng nhập để thi"));
  expect(router.push).toHaveBeenCalledWith("/login");
  expect(router.replace).not.toHaveBeenCalled();
  mockUser = { id: "u1" };
});
it("keeps the sheet recoverable when the source fails", async () => {
  mockSource
    .mockRejectedValueOnce(new Error("Chưa tải được đề"))
    .mockResolvedValueOnce([{ id: "reading", part: 5 }]);
  await mount();
  expect(await screen.findByText("Chưa tải được đề")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("Chỉ Reading")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});

jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: () => true,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
