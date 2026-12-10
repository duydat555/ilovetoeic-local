import React from "react";
import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import { Alert } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Exam from "../src/app/exam";
import { examDraftKey } from "../src/features/exam-draft";

type Init = { method?: string; body?: string } | undefined;
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
let mockParams: Record<string, string> = {};
const mockPrevent: {
  enabled: boolean;
  cb?: (e: { repeat: () => void }) => void;
} = {
  enabled: false,
};
const mockAudio: Record<string, unknown>[] = [];
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  mediaUrl: (v?: string) => (v ? `http://127.0.0.1/${v}` : undefined),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  featureForPath: () => "mock_test",
  useFeatureFlags: () => ({
    allowed: () => true,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("../src/components/html-content", () => ({
  HtmlContent: ({ html }: { html?: string | null }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text: T } = require("react-native");
    return html ? <T>{html}</T> : null;
  },
}));
jest.mock("../src/components/question-media", () => ({
  QuestionAudio: (props: Record<string, unknown>) => {
    mockAudio.push(props);
    return null;
  },
  QuestionImage: () => null,
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  usePathname: () => "/exam",
  useLocalSearchParams: () => mockParams,
  usePreventRemove: (
    enabled: boolean,
    cb: (e: { repeat: () => void }) => void,
  ) => {
    mockPrevent.enabled = enabled;
    mockPrevent.cb = cb;
  },
}));

const q = (id: string, part: number, n: number, extra = {}) => ({
  id,
  part,
  question_number: n,
  question_text: part >= 3 ? `Question ${n}` : null,
  option_a: part >= 3 ? "alpha" : null,
  option_b: part >= 3 ? "beta" : null,
  option_c: part >= 3 ? "gamma" : null,
  option_d: part >= 3 ? "delta" : null,
  correct_answer: "A",
  explanation_vi: null,
  ...extra,
});
const source = (questions: unknown[]) => ({
  standalone_questions: questions,
  passages: [],
});
const graded = (extra = {}) => ({
  attempt_id: "uuid-1",
  test_name: "ETS 2024 Test 1",
  test_year: 2024,
  listening_correct: 1,
  reading_correct: 0,
  total_correct: 1,
  listening_score: 5,
  reading_score: 5,
  total_score: 0,
  results: [
    {
      question_id: "q1",
      part: 1,
      user_answer: "A",
      correct_answer: "A",
      is_correct: true,
    },
  ],
  ...extra,
});
const mount = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: Infinity } },
        })
      }
    >
      <Exam />
    </QueryClientProvider>,
  );
const bodyOf = (path: string) => {
  const call = mockApi.mock.calls.find(([p]) => p === path);
  return call ? JSON.parse(String(call[1]?.body)) : undefined;
};
const routeApi = (questions: unknown[], result = graded()) =>
  mockApi.mockImplementation(async (path) => {
    if (path.endsWith("/full")) return source(questions);
    if (path.endsWith("/submit")) return result;
    return { success: true };
  });

beforeEach(async () => {
  mockAudio.length = 0;
  mockPrevent.enabled = false;
  await AsyncStorage.clear();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("submits a 7-Part, 150-question exam with the real user id as a partial exam and saves the server attempt id", async () => {
  mockParams = { testId: "t1", title: "Đề 1", parts: "all" };
  const questions = Array.from({ length: 150 }, (_, i) =>
    q(i === 0 ? "q1" : `q${i + 1}`, Math.min(7, Math.floor(i / 22) + 1), i + 1),
  );
  routeApi(questions);
  await mount();
  await fireEvent.press(await screen.findByText("Bắt đầu thi"));
  await fireEvent.press(screen.getByLabelText("A. Đáp án A"));
  await fireEvent.press(screen.getByText("Nộp bài thi"));
  const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () => buttons.find((b) => b.text === "Nộp bài")!.onPress!());
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/study-attempts/uuid-1",
      expect.objectContaining({ method: "PUT" }),
    ),
  );
  const submit = bodyOf("/tests/t1/submit");
  expect(submit.user_id).toBe("u1");
  expect(submit.question_ids).toHaveLength(150);
  expect(submit.answers).toEqual([{ question_id: "q1", selected_option: "A" }]);
  const saved = bodyOf("/study-attempts/uuid-1");
  expect(saved.id).toBe("uuid-1");
  expect(saved.userId).toBe("u1");
  expect(saved.totalScore).toBeUndefined();
  expect(saved.metadata.is_partial).toBe(true);
  expect(saved.metadata.part_breakdown).toEqual([
    { part: "Part 1", correct: 1, total: 1 },
  ]);
  expect(bodyOf("/user-question-activity/batch").attemptId).toBe("uuid-1");
  expect(await screen.findByText("Kết quả luyện thi một phần")).toBeTruthy();
  expect(screen.queryByText(/\/990/)).toBeNull();
  expect(
    await AsyncStorage.getItem(examDraftKey("u1", "t1", "all")),
  ).toBeNull();
});

it("keeps Part 2 answerable with exactly A/B/C and hides the spoken text", async () => {
  mockParams = { testId: "t1", parts: "2" };
  routeApi([q("p2", 2, 7, { option_a: "", option_b: null, option_c: null })]);
  await mount();
  await fireEvent.press(await screen.findByText("Bắt đầu thi"));
  const radios = screen.getAllByRole("radio");
  expect(radios.map((r) => r.props.accessibilityLabel)).toEqual([
    "A. Đáp án A",
    "B. Đáp án B",
    "C. Đáp án C",
  ]);
  await fireEvent.press(screen.getByLabelText("C. Đáp án C"));
  expect(
    screen.getByLabelText("C. Đáp án C").props.accessibilityState.checked,
  ).toBe(true);
});

it("restores a draft and auto-submits exactly once when time runs out", async () => {
  jest.useFakeTimers({ now: new Date("2026-12-05T08:00:00Z") });
  mockParams = { testId: "t1", parts: "1" };
  routeApi([q("q1", 1, 1), q("q2", 1, 2)]);
  // Part 1 lasts 5 minutes; 60 seconds are left.
  await AsyncStorage.setItem(
    examDraftKey("u1", "t1", "1"),
    JSON.stringify({ answers: { q1: "B" }, startedAt: Date.now() - 240_000 }),
  );
  await mount();
  expect(await screen.findByText("Bạn có bài thi đang làm dở")).toBeTruthy();
  await fireEvent.press(screen.getByText("Làm tiếp"));
  expect(
    screen.getByLabelText("B. Đáp án B").props.accessibilityState.checked,
  ).toBe(true);
  await act(async () => {
    jest.advanceTimersByTime(61_000);
  });
  await act(async () => {
    jest.advanceTimersByTime(3_000);
  });
  await waitFor(() =>
    expect(
      mockApi.mock.calls.filter(([p]) => p === "/study-attempts/uuid-1"),
    ).toHaveLength(1),
  );
  const submits = mockApi.mock.calls.filter(([p]) => p.endsWith("/submit"));
  expect(submits).toHaveLength(1);
  expect(JSON.parse(String(submits[0][1]?.body)).answers).toEqual([
    { question_id: "q1", selected_option: "B" },
  ]);
});

it("locks Listening audio in a full test and moves on when the recording ends", async () => {
  mockParams = { testId: "t1", parts: "all" };
  routeApi([
    q("a1", 1, 1, { audio_url: "one.mp3" }),
    q("a2", 1, 2, { audio_url: "two.mp3" }),
    q("r1", 5, 101),
  ]);
  await mount();
  await fireEvent.press(await screen.findByText("Bắt đầu thi"));
  expect(screen.getByText("Part 1 · Câu 1")).toBeTruthy();
  const first = mockAudio[mockAudio.length - 1];
  expect(first).toEqual(
    expect.objectContaining({ autoPlay: true, locked: true }),
  );
  await act(async () => (first.onEnded as () => void)());
  expect(screen.getByText("Part 1 · Câu 2")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Câu trước" }).props.accessibilityState
      .disabled,
  ).toBe(true);
});

it("asks to confirm before leaving a running exam (Android back)", async () => {
  mockParams = { testId: "t1", parts: "5" };
  routeApi([q("r1", 5, 101)]);
  await mount();
  await screen.findByText("Bắt đầu thi");
  expect(mockPrevent.enabled).toBe(false);
  await fireEvent.press(screen.getByText("Bắt đầu thi"));
  expect(mockPrevent.enabled).toBe(true);
  const repeat = jest.fn();
  await act(async () => mockPrevent.cb!({ repeat }));
  expect(Alert.alert).toHaveBeenCalledWith(
    "Rời bài thi?",
    expect.any(String),
    expect.any(Array),
  );
  expect(repeat).not.toHaveBeenCalled();
});
