import React from "react";
import { expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import AttemptReview from "../src/app/attempt-review";

const mockApi = jest.fn<(path: string) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string) => mockApi(path),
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
jest.mock("../src/components/html-content", () => ({
  HtmlContent: ({ html }: { html?: string | null }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return html ? <Text>{html}</Text> : null;
  },
}));
const mockAudio = jest.fn();
jest.mock("../src/components/question-media", () => ({
  QuestionAudio: (props: { uri: string }) => {
    mockAudio(props.uri);
    return null;
  },
  QuestionImage: () => null,
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => "/attempt-review",
  useLocalSearchParams: () => ({ id: "uuid-1" }),
}));

const question = (
  id: string,
  n: number,
  status: "correct" | "wrong" | "skipped",
  extra = {},
) => ({
  id,
  displayNumber: n,
  questionNumber: n,
  part: 3,
  promptText: `Câu hỏi ${n}`,
  choices: ["A", "B", "C", "D"].map((c) => ({ id: c, text: `Lựa chọn ${c}` })),
  selectedAnswer:
    status === "skipped" ? null : status === "correct" ? "A" : "B",
  correctAnswer: "A",
  status,
  explanation: "",
  explanationEn: "",
  translation: "",
  optionsTranslation: "",
  passageText: "",
  passageTranslationHtml: "",
  transcript: "Man: Hello",
  audioUrl: "talk.mp3",
  ...extra,
});

it("shows the partial summary, per-Part breakdown, one audio per group and filters wrong answers", async () => {
  mockApi.mockResolvedValueOnce({
    attempt: {
      id: "uuid-1",
      userId: "u1",
      testId: "t1",
      testName: "ETS 2024 Test 1",
      mode: "exam",
      totalQuestions: 3,
      answeredQuestions: 2,
      correctAnswers: 1,
      accuracyRate: 33.3,
      timeSpentSeconds: 600,
      listeningCorrect: 1,
      readingCorrect: 0,
      listeningScore: 165,
      readingScore: 5,
      totalScore: 0,
      answers: {},
      questionIds: ["a", "b", "c"],
      metadata: {
        is_partial: true,
        selected_parts: [3],
        part_breakdown: [{ part: "Part 3", correct: 1, total: 3 }],
      },
      completedAt: "2026-12-01T10:00:00Z",
    },
    questions: [
      question("a", 32, "correct"),
      question("b", 33, "wrong"),
      question("c", 34, "skipped"),
    ],
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AttemptReview />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("ETS 2024 Test 1")).toBeTruthy();
  expect(
    screen.getByText("Bài một phần không quy đổi thành điểm TOEIC toàn đề."),
  ).toBeTruthy();
  expect(screen.queryByText(/\/990/)).toBeNull();
  expect(screen.getByText(/Đúng 1 · Sai 1 · Bỏ qua 1/)).toBeTruthy();
  expect(screen.getByText("Part 3: 1/3 câu đúng · 33%")).toBeTruthy();
  // Three questions on one recording: one player, one transcript.
  expect(mockAudio).toHaveBeenCalledTimes(1);
  expect(screen.getAllByText("Man: Hello")).toHaveLength(1);

  await fireEvent.press(screen.getByText("Sai (1)"));
  expect(screen.getAllByText(/^Câu \d+ · Part 3/)).toHaveLength(1);
  expect(screen.getByText("Câu 33 · Part 3 · Sai")).toBeTruthy();

  await fireEvent.press(screen.getByText("Luyện 1 câu sai"));
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/wrong-questions",
    params: { source: "test", testId: "t1" },
  });
});

it("shows the total score only for a complete 200-question exam", async () => {
  mockApi.mockResolvedValueOnce({
    attempt: {
      id: "uuid-2",
      userId: "u1",
      testId: "t1",
      mode: "exam",
      totalQuestions: 200,
      answeredQuestions: 200,
      correctAnswers: 150,
      accuracyRate: 75,
      timeSpentSeconds: 7000,
      listeningScore: 400,
      readingScore: 350,
      totalScore: 750,
      answers: {},
      questionIds: [],
      metadata: { is_partial: false, selected_parts: [1, 2, 3, 4, 5, 6, 7] },
      completedAt: "2026-12-01T10:00:00Z",
    },
    questions: [question("a", 1, "correct")],
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AttemptReview />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("750/990")).toBeTruthy();
  expect(screen.getByText("Listening 400 · Reading 350")).toBeTruthy();
});

it("shows the evidence panel instead of the raw explanation and offers AI help", async () => {
  mockApi.mockResolvedValueOnce({
    attempt: {
      id: "uuid-3",
      userId: "u1",
      mode: "practice",
      totalQuestions: 1,
      answeredQuestions: 1,
      correctAnswers: 0,
      accuracyRate: 0,
      timeSpentSeconds: 60,
      answers: {},
      questionIds: ["e"],
      metadata: {},
      completedAt: "2026-12-01T10:00:00Z",
    },
    questions: [
      question("e", 5, "wrong", {
        explanation: 'Dẫn chứng: "He left early" (Anh ấy về sớm)',
      }),
    ],
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AttemptReview />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Giải thích câu 5")).toBeTruthy();
  expect(screen.getByText('"He left early"')).toBeTruthy();
  expect(screen.getByText("Nhờ AI giải thích")).toBeTruthy();
});
