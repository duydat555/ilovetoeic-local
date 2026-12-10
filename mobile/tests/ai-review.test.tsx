import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Prediction from "../src/app/prediction";

class FakeApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
const mockApi =
  jest.fn<(path: string, init?: { method?: string }) => Promise<unknown>>();
let mockAiOn = true;
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: { method?: string }) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    loading: false,
    allowed: (k: string) => k !== "ai_voice" || mockAiOn,
  }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true },
}));
jest.mock("../src/services/progress", () => ({
  gamificationService: {
    getPrediction: () => Promise.reject(new Error("Chưa đủ dữ liệu")),
  },
}));

const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Prediction />
    </QueryClientProvider>,
  );
beforeEach(() => {
  mockApi.mockReset();
  mockAiOn = true;
});

it("asks the AI for a review and shows strengths and plan", async () => {
  mockApi.mockResolvedValue({
    summary: "Bạn tiến bộ đều.",
    strengths: ["Part 5 chắc"],
    weaknesses: ["Part 3 còn chậm"],
    plan: ["Mỗi ngày 10 câu Part 3"],
    cached: false,
    stats: { active_days: 5, window_days: 30 },
  });
  await view();
  await fireEvent.press(
    await screen.findByRole("button", { name: "Nhờ AI nhận xét" }),
  );
  expect(await screen.findByText("Bạn tiến bộ đều.")).toBeTruthy();
  expect(screen.getByText("• Part 5 chắc")).toBeTruthy();
  expect(screen.getByText("• Mỗi ngày 10 câu Part 3")).toBeTruthy();
  expect(mockApi).toHaveBeenCalledWith(
    "/ai/review",
    expect.objectContaining({ method: "POST" }),
  );
});

it("explains a 422 (no recent practice) in plain Vietnamese", async () => {
  mockApi.mockRejectedValue(new FakeApiError("x", 422));
  await view();
  await fireEvent.press(
    await screen.findByRole("button", { name: "Nhờ AI nhận xét" }),
  );
  expect(
    await screen.findByText(/Bạn chưa làm câu nào trong 30 ngày qua/),
  ).toBeTruthy();
});

it("hides the card when the AI feature is off", async () => {
  mockAiOn = false;
  await view();
  expect(screen.queryByText("AI nhận xét tiến độ")).toBeNull();
});
