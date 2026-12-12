import React from "react";
import { expect, it, jest } from "@jest/globals";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockApi =
  jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: RequestInit) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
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
    router: { push: jest.fn(), back: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/ai-flashcards",
  };
});
const { default: AiFlashcards } =
  require("../src/app/ai-flashcards") as typeof import("../src/app/ai-flashcards");

it("marks the correct option after revealing and encodes the card id", async () => {
  mockApi.mockImplementation(async (path) => {
    if (path.startsWith("/ai/flashcards/due"))
      return {
        cards: [
          {
            id: "card/1",
            point: "Giới từ chỉ thời gian",
            rule: "Dùng on với ngày.",
            exampleEn: "on Monday",
            exampleVi: "vào thứ Hai",
            question: {
              text: "The meeting is ___ Monday.",
              correct: "b",
              options: { A: "in", B: "on", C: "at", D: "" },
            },
          },
        ],
      };
    if (path === "/ai/flashcards/summary")
      return { total: 1, due: 1, available: 0 };
    return { intervalDays: 1 };
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AiFlashcards />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("on")).toBeTruthy();
  expect(screen.queryByText("Đáp án đúng")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Lật thẻ" }));
  expect(screen.getByText("Đáp án đúng")).toBeTruthy();
  const isSelected = (text: string) => {
    for (let n = screen.getByText(text).parent; n; n = n.parent)
      if (n.props?.accessibilityState)
        return !!n.props.accessibilityState.selected;
    return false;
  };
  expect(isSelected("on")).toBe(true);
  expect(isSelected("in")).toBe(false);
  await fireEvent.press(screen.getByRole("button", { name: "Đã nhớ" }));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/ai/flashcards/card%2F1/review",
      expect.objectContaining({ method: "POST" }),
    ),
  );
});
