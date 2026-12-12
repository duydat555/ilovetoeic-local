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
    usePathname: () => "/vocabulary-library",
    useLocalSearchParams: () => mockParams,
  };
});
jest.mock("expo-speech", () => ({ stop: jest.fn(), speak: jest.fn() }));
const { default: Library } =
  require("../src/app/vocabulary-library") as typeof import("../src/app/vocabulary-library");

const renderWith = (client: QueryClient) =>
  render(
    <QueryClientProvider client={client}>
      <Library />
    </QueryClientProvider>,
  );
beforeEach(() => {
  mockApi.mockReset();
});

it("bookmarking a system word refreshes the learner's notebook", async () => {
  mockParams = { setId: "set-1", topicId: "topic-1" };
  mockApi.mockImplementation(async (path) =>
    path.endsWith("/bookmark")
      ? { success: true, bookmarked: true }
      : {
          data: [
            {
              id: "sys-1",
              word: "invoice",
              meaningVi: "hóa đơn",
              phonetic: "",
              partOfSpeech: "noun",
              exampleEn: "",
              exampleVi: "",
              topicId: "topic-1",
              topicName: "Kế toán",
              bookmarked: false,
            },
          ],
          total: 1,
          topicName: "Kế toán",
        },
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = jest.spyOn(client, "invalidateQueries");
  await renderWith(client);
  await fireEvent.press(
    await screen.findByRole("button", { name: "Lưu vào sổ tay" }),
  );
  await waitFor(() =>
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["vocabulary", "learner"],
    }),
  );
  expect(mockApi).toHaveBeenCalledWith(
    "/vocabulary/words/sys-1/bookmark",
    expect.objectContaining({ method: "POST" }),
  );
  await fireEvent.press(screen.getByRole("button", { name: "Học chủ đề này" }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/vocabulary-study",
    params: { systemTopicId: "topic-1" },
  });
});

it("opens the library on the category from the link", async () => {
  mockParams = { category: "ielts" };
  mockApi.mockResolvedValue({ data: [] });
  await renderWith(
    new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/vocabulary/sets?category=ielts",
      undefined,
    ),
  );
  await fireEvent.press(
    screen.getByRole("button", { name: "Nhóm bộ từ: IELTS" }),
  );
  await fireEvent.press(await screen.findByRole("button", { name: "TOEIC" }));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/vocabulary/sets?category=toeic",
      undefined,
    ),
  );
});
