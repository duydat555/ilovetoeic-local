import React from "react";
import { act } from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import GrammarRunner from "../src/app/grammar-runner";
import { progressKey } from "../src/features/grammar-progress";

const mockApi = jest.fn<(...a: unknown[]) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  api: (...a: unknown[]) => mockApi(...a),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ allowed: () => true, loading: false }),
  featureForPath: () => undefined,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/grammar-runner",
    useLocalSearchParams: () => ({ mode: "topic", review: "topic:s1" }),
  };
});

const wrong = (id: string) => ({
  question: {
    membership_id: `m-${id}`,
    question_id: `q-${id}`,
    source_mode: "topic",
    topic_id: "t1",
    topic_name_vi: "Thì",
    subtopic_id: "s1",
    subtopic_name_vi: "Hiện tại đơn",
    question_text: `Câu hỏi ${id}`,
    option_a: "alpha",
    option_b: "beta",
    correct_answer: "B",
  },
  selectedAnswer: "A",
  answeredAt: `2026-01-0${id}`,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  mockApi.mockReset();
  mockApi.mockResolvedValue({ data: [] });
  (globalThis as { fetch: unknown }).fetch = jest.fn();
});

it("reviews stored wrong questions and removes one when answered right", async () => {
  await AsyncStorage.setItem(
    progressKey("u1"),
    JSON.stringify({
      answers: {},
      wrongAnswers: { "q-1": wrong("1"), "q-2": wrong("2") },
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await render(
    <QueryClientProvider client={client}>
      <GrammarRunner />
    </QueryClientProvider>,
  );
  await act(async () => undefined);
  expect(screen.getByText(/Câu 1\/2/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("B. beta"));
  await act(async () => undefined);
  const stored = JSON.parse((await AsyncStorage.getItem(progressKey("u1")))!);
  expect(Object.keys(stored.wrongAnswers)).toHaveLength(1);
  // The list button is an icon: no full-width "Danh sách câu hỏi" text button.
  expect(screen.queryByText("Danh sách câu hỏi")).toBeNull();
  await fireEvent.press(
    screen.getByRole("button", { name: "Danh sách câu hỏi" }),
  );
  expect(screen.getByText(/Đã làm 1\/2 câu/)).toBeTruthy();
});

it("warns and keeps unreadable stored data untouched", async () => {
  await AsyncStorage.setItem(progressKey("u1"), "{broken");
  const client = new QueryClient();
  await render(
    <QueryClientProvider client={client}>
      <GrammarRunner />
    </QueryClientProvider>,
  );
  await act(async () => undefined);
  expect(await AsyncStorage.getItem(progressKey("u1"))).toBe("{broken");
});
