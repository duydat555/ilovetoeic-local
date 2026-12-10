import React from "react";
import { jest, it, expect } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";
import History from "../src/app/history";
const mockAttempts = jest.fn<() => Promise<unknown>>();
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  featureForPath: () => undefined,
  useFeatureFlags: () => ({ allowed: () => true }),
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn() },
  usePathname: () => "/history",
}));
jest.mock("../src/services/practice-progress", () => ({
  practiceProgress: { attempts: () => mockAttempts() },
}));
it("opens History using the same cached attempt array as Practice and Tests", async () => {
  const cache = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Infinity, staleTime: Infinity, retry: false },
    },
  });
  cache.setQueryData(
    ["attempts", "learner"],
    [
      {
        id: "run-1",
        testName: "Bài từ tab Luyện tập",
        totalQuestions: 20,
        correctAnswers: 15,
        accuracyRate: 75,
        timeSpentSeconds: 60,
        completedAt: "2026-11-20T12:00:00Z",
      },
    ],
  );
  await render(
    <QueryClientProvider client={cache}>
      <History />
    </QueryClientProvider>,
  );
  expect(screen.getByText("Bài từ tab Luyện tập")).toBeTruthy();
  expect(screen.getByText("15/20 câu đúng · 75%")).toBeTruthy();
  expect(mockAttempts).not.toHaveBeenCalled();
});
