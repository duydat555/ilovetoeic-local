import { jest, it, expect, beforeEach } from "@jest/globals";
import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PracticeRunner from "../src/app/practice-runner";

type Init = RequestInit | undefined;
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
let mockParams: Record<string, string> = {};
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
jest.mock("../src/core/bookmarks", () => ({
  useBookmarks: () => ({ saved: {}, error: "", toggle: jest.fn() }),
}));
jest.mock("../modules/toeic-native", () => ({
  answerFeedback: jest.fn(async () => undefined),
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    useLocalSearchParams: () => mockParams,
    usePreventRemove: () => undefined,
  };
});

const question = (id: string, correct: string, extra: object = {}) => ({
  id,
  test_id: "t1",
  part: 5,
  question_number: 101,
  question_text: `Prompt ${id}`,
  option_a: `${id} alpha`,
  option_b: `${id} bravo`,
  option_c: `${id} charlie`,
  option_d: `${id} delta`,
  correct_answer: correct,
  explanation_vi: null,
  difficulty_level: 2,
  ...extra,
});
const q1 = question("q1", "A");
const q2 = question("q2", "B");
let levelQuestions: unknown[] = [q1, q2];
let session: unknown = null;
let wrong: unknown[] = [];
let failPut = 0;
const calls = (prefix: string, method?: string) =>
  mockApi.mock.calls.filter(
    ([path, init]) =>
      path.startsWith(prefix) &&
      (!method || (init?.method ?? "GET") === method),
  );
const body = (init?: Init) => JSON.parse(String(init?.body));

beforeEach(() => {
  mockParams = { part: "5", level: "2" };
  levelQuestions = [q1, q2];
  session = null;
  wrong = [];
  failPut = 0;
  mockApi.mockReset();
  mockApi.mockImplementation(async (path, init) => {
    if (path.startsWith("/practice-by-level/questions"))
      return { questions: levelQuestions, passages: {} };
    if (path.startsWith("/practice-sessions/"))
      return (init?.method ?? "GET") === "GET" ? { session } : {};
    if (path.startsWith("/wrong-questions")) return { data: wrong };
    if (path.startsWith("/study-attempts/") && failPut-- > 0)
      throw new Error("Máy chủ đang bận");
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
      <PracticeRunner />
    </QueryClientProvider>,
  );
  return { invalidate };
};
const answer = async (text: string, last = false) => {
  await fireEvent.press(await screen.findByText(text));
  await fireEvent.press(screen.getByText("Kiểm tra đáp án"));
  await fireEvent.press(
    await screen.findByText(last ? "Xem kết quả" : "Câu tiếp theo"),
  );
};

it("saves the result as soon as the summary opens, without tapping save", async () => {
  const { invalidate } = await mount();
  await answer("q1 alpha");
  await answer("q2 alpha", true);
  await waitFor(() => expect(calls("/study-attempts/", "PUT")).toHaveLength(1));
  const batch = calls("/user-question-activity/batch", "POST");
  expect(batch.length).toBeGreaterThan(0);
  const [put] = calls("/study-attempts/", "PUT");
  const attempt = body(put[1]);
  expect(body(batch[batch.length - 1][1])).toMatchObject({
    attemptId: attempt.id,
    sourceType: "level",
    level: 2,
  });
  expect(attempt).toMatchObject({
    part: 5,
    level: 2,
    accuracyRate: 50,
    correctAnswers: 1,
    answeredQuestions: 2,
    totalQuestions: 2,
    metadata: {
      source: "level_practice",
      is_wrong_retry: false,
      selected_part: 5,
      selected_level: 2,
    },
  });
  expect(await screen.findByText(/đã được lưu/)).toBeTruthy();
  expect(screen.queryByText("Thử lưu lại")).toBeNull();
  const keys = invalidate.mock.calls.map(
    ([filters]) => (filters as { queryKey: string[] }).queryKey[0],
  );
  for (const key of [
    "level-stats",
    "attempts",
    "wrong",
    "wrong-level",
    "dashboard-listening-wrong",
    "summary",
    "practice-summary",
    "level-info",
    "level",
  ])
    expect(keys).toContain(key);
  // The finished draft is removed.
  expect(calls("/practice-sessions/", "DELETE")).toHaveLength(1);
});

it("keeps the same attempt id when saving fails and the learner retries", async () => {
  failPut = 1;
  await mount();
  await answer("q1 alpha");
  await answer("q2 bravo", true);
  await fireEvent.press(await screen.findByText("Thử lưu lại"));
  await waitFor(() => expect(calls("/study-attempts/", "PUT")).toHaveLength(2));
  const [first, second] = calls("/study-attempts/", "PUT");
  expect(second[0]).toBe(first[0]);
  expect(body(second[1]).id).toBe(body(first[1]).id);
  expect(await screen.findByText(/đã được lưu/)).toBeTruthy();
});

it("offers exactly A/B/C for Part 2 without options and hides their text until checked", async () => {
  levelQuestions = [
    {
      ...question("p2", "C"),
      part: 2,
      question_text: "Where is the meeting?",
      option_a: null,
      option_b: null,
      option_c: null,
      option_d: null,
    },
  ];
  mockParams = { part: "2", level: "2" };
  await mount();
  expect(await screen.findByText("Đáp án A")).toBeTruthy();
  expect(screen.getByText("Đáp án B")).toBeTruthy();
  expect(screen.getByText("Đáp án C")).toBeTruthy();
  expect(screen.queryByText("Đáp án D")).toBeNull();
  expect(screen.queryByText("Where is the meeting?")).toBeNull();
  await fireEvent.press(screen.getByText("Đáp án C"));
  await fireEvent.press(screen.getByText("Kiểm tra đáp án"));
  expect(await screen.findByText("Where is the meeting?")).toBeTruthy();
  expect(screen.getByText("(C)")).toBeTruthy();
  expect(screen.queryByText("(D)")).toBeNull();
});

it("retries only the wrong questions and marks the attempt as a retry", async () => {
  mockParams = { part: "5", level: "2", wrongSource: "level" };
  wrong = [
    { questionId: "q2", part: 5, level: 2, testId: "t1", wrongCount: 1 },
  ];
  await mount();
  expect(await screen.findByText("q2 alpha")).toBeTruthy();
  expect(screen.queryByText("q1 alpha")).toBeNull();
  expect(calls("/wrong-questions")[0][0]).toBe(
    "/wrong-questions?source_type=level&part=5&level=2",
  );
  await answer("q2 bravo", true);
  await waitFor(() => expect(calls("/study-attempts/", "PUT")).toHaveLength(1));
  const attempt = body(calls("/study-attempts/", "PUT")[0][1]);
  expect(attempt.questionIds).toEqual(["q2"]);
  expect(attempt.metadata).toMatchObject({
    source: "wrong_practice",
    is_wrong_retry: true,
    wrong_source: "level",
    selected_parts: [5],
    selected_part: 5,
    selected_level: 2,
  });
  // A retry never opens or writes a resumable draft.
  expect(calls("/practice-sessions/")).toHaveLength(0);
});

it("resumes a saved draft with its group and attempt id", async () => {
  session = {
    sessionKey: "toeic-practice:level-2:5",
    attemptId: "resume-1",
    sourceType: "level",
    level: 2,
    partScope: "5",
    currentGroupIndex: 1,
    secondsSpent: 30,
    answers: { q1: "A" },
    checkedGroupIds: ["question:q1"],
  };
  await mount();
  expect(await screen.findByText(/học tiếp lượt làm dở/)).toBeTruthy();
  expect(decodeURIComponent(calls("/practice-sessions/")[0][0])).toBe(
    "/practice-sessions/toeic-practice:level-2:5",
  );
  expect(screen.getByText("q2 alpha")).toBeTruthy();
  await answer("q2 bravo", true);
  await waitFor(() => expect(calls("/study-attempts/", "PUT")).toHaveLength(1));
  const [put] = calls("/study-attempts/", "PUT");
  expect(put[0]).toBe("/study-attempts/resume-1");
  expect(body(put[1])).toMatchObject({ correctAnswers: 2, accuracyRate: 100 });
});

it("shows evidence, key vocabulary and the AI help after checking, and saves a word", async () => {
  levelQuestions = [
    question("e1", "A", {
      explanation_vi:
        'Dẫn chứng: "We will meet" (Gặp nhau)\nParaphrase: meet => get together',
      tu_vung: "promoted : được thăng chức",
    }),
  ];
  mockApi.mockImplementation(async (path, init) => {
    if (path.startsWith("/practice-by-level/questions"))
      return { questions: levelQuestions, passages: {} };
    if (path.startsWith("/practice-sessions/"))
      return (init?.method ?? "GET") === "GET" ? { session: null } : {};
    if (path === "/vocabulary") return { data: [] };
    if (path === "/translate")
      return {
        source_text: "promoted",
        translated_text: "được thăng chức",
        word_type: "vocabulary",
        examples: [],
        synonyms: [],
      };
    if (path.startsWith("/vocabulary/") && init?.method === "PUT")
      return { success: true };
    if (path === "/ai/explain") return { explanation: "AI nói: chọn A." };
    return { success: true };
  });
  await mount();
  await fireEvent.press(await screen.findByText("e1 alpha"));
  await fireEvent.press(screen.getByText("Kiểm tra đáp án"));
  expect(await screen.findByText("Giải thích câu 1")).toBeTruthy();
  expect(screen.getByText("Gặp nhau", { exact: false })).toBeTruthy();
  expect(screen.getByText("get together")).toBeTruthy();
  expect(screen.getByText("promoted")).toBeTruthy();
  await fireEvent.press(screen.getByText("Lưu"));
  await waitFor(() => expect(calls("/vocabulary/", "PUT")).toHaveLength(1));
  expect(await screen.findByText("Đã lưu")).toBeTruthy();
  await fireEvent.press(screen.getByText("Nhờ AI giải thích"));
  expect(await screen.findByText("AI nói: chọn A.")).toBeTruthy();
  expect(body(calls("/ai/explain", "POST")[0][1])).toEqual({
    question_id: "e1",
    selected: "A",
  });
});
