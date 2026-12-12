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
    usePathname: () => "/vocabulary-study",
    useLocalSearchParams: () => mockParams,
  };
});
jest.mock("expo-speech", () => ({ stop: jest.fn(), speak: jest.fn() }));
const { default: Study } =
  require("../src/app/vocabulary-study") as typeof import("../src/app/vocabulary-study");

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

it("picks mode and count from dropdowns, then starts", async () => {
  mockApi.mockResolvedValue({ data: [] });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Study />
    </QueryClientProvider>,
  );
  await fireEvent.press(
    await screen.findByRole("button", { name: /^Cách luyện: / }),
  );
  await fireEvent.press(
    await screen.findByRole("button", { name: "Chọn nghĩa" }),
  );
  await fireEvent.press(screen.getByRole("button", { name: /^Số từ: / }));
  await fireEvent.press(await screen.findByRole("button", { name: "20 từ" }));
  expect(
    screen.getByRole("button", { name: "Cách luyện: Chọn nghĩa" }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Số từ: 20 từ" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Bắt đầu" })).toBeTruthy();
});
