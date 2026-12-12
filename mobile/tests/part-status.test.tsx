import { jest, it, expect, beforeEach } from "@jest/globals";
import React from "react";
import { Alert } from "react-native";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import PartStatus from "../src/app/part-status";

type Init = RequestInit | undefined;
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  ...(jest.requireActual("../src/core/api") as object),
  api: (path: string, init?: Init) => mockApi(path, init),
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
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ part: "5", level: "2" }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.mockReset();
  mockApi.mockImplementation(async (path) => {
    if (path === "/study-attempts") return { data: [] };
    if (path.startsWith("/wrong-questions"))
      return {
        data: [
          { questionId: "q1", part: 5, level: 2, testId: "t", wrongCount: 1 },
          { questionId: "q9", part: 6, level: 2, testId: "t", wrongCount: 1 },
        ],
      };
    return { success: true };
  });
});
const mount = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = jest.spyOn(client, "invalidateQueries");
  await render(
    <QueryClientProvider client={client}>
      <PartStatus />
    </QueryClientProvider>,
  );
  return { invalidate };
};

it("deletes this Part and Level after confirmation and refreshes progress", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const { invalidate } = await mount();
  await fireEvent.press(await screen.findByLabelText("Thao tác khác"));
  await fireEvent.press(
    await screen.findByLabelText("Xóa lịch sử Part và Level này"),
  );
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.calls[0][2]!;
  expect(mockApi.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(
    false,
  );
  await buttons.find((b) => b.style === "destructive")!.onPress!();
  await waitFor(() =>
    expect(
      mockApi.mock.calls.find(([, i]) => i?.method === "DELETE")?.[0],
    ).toBe("/study-attempts?source_type=level&part=5&level=2"),
  );
  await waitFor(() => {
    const keys = invalidate.mock.calls.map(
      ([f]) => (f as { queryKey: string[] }).queryKey[0],
    );
    for (const key of [
      "attempts",
      "level-stats",
      "wrong",
      "wrong-level",
      "summary",
      "level",
    ])
      expect(keys).toContain(key);
  });
});

it("retries the whole wrong queue of this Part and Level", async () => {
  await mount();
  await fireEvent.press(await screen.findByText("Luyện lại 1 câu sai"));
  expect(router.replace).toHaveBeenCalledWith({
    pathname: "/practice-runner",
    params: { part: 5, level: 2, wrongSource: "level" },
  });
});
