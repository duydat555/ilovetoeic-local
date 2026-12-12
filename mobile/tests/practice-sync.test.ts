import { jest, it, expect, beforeEach } from "@jest/globals";
import type { StudyAttempt } from "../../packages/shared/src/types";
const mockApi =
  jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (...args: [string, RequestInit?]) => mockApi(...args),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
import {
  completePractice,
  levelAttempt,
  practiceMetadata,
} from "../src/features/practice";
import { buildPracticeGroups } from "../src/features/practice-groups";
import { mergeLevelPassages } from "../src/services/learning";
import { createActivityQueue } from "../src/services/practice-session";
const attempt: StudyAttempt = {
  id: "stable-attempt-id",
  userId: "fixture-user",
  mode: "practice",
  part: 5,
  level: 2,
  totalQuestions: 101,
  answeredQuestions: 101,
  correctAnswers: 51,
  accuracyRate: (51 / 101) * 100,
  timeSpentSeconds: 100,
  answers: Object.fromEntries(
    Array.from({ length: 101 }, (_, i) => [`q-${i}`, "A"]),
  ),
  questionIds: Array.from({ length: 101 }, (_, i) => `q-${i}`),
  completedAt: "2026-11-17T12:00:00.000Z",
};
beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockResolvedValue({ success: true });
});
it("splits activity at the server limit, then records the same attempt", async () => {
  await completePractice(attempt);
  expect(mockApi).toHaveBeenCalledTimes(4);
  const calls = mockApi.mock.calls;
  expect(
    calls
      .slice(0, 3)
      .map(([, init]) => JSON.parse(String(init?.body)).answers.length),
  ).toEqual([50, 50, 1]);
  expect(
    calls
      .slice(0, 3)
      .every(
        ([, init]) => JSON.parse(String(init?.body)).attemptId === attempt.id,
      ),
  ).toBe(true);
  expect(calls[3][0]).toBe("/study-attempts/stable-attempt-id");
  expect(JSON.parse(String(calls[3][1]?.body)).id).toBe(attempt.id);
});
it("does not claim completion after a failed batch, and retries with the original id", async () => {
  mockApi.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline"));
  await expect(completePractice(attempt)).rejects.toThrow("offline");
  expect(
    mockApi.mock.calls.some(([path]) => path.startsWith("/study-attempts/")),
  ).toBe(false);
  mockApi.mockReset();
  mockApi.mockResolvedValue({});
  await completePractice(attempt);
  expect(
    mockApi.mock.calls
      .slice(0, 3)
      .every(
        ([, init]) =>
          JSON.parse(String(init?.body)).attemptId === "stable-attempt-id",
      ),
  ).toBe(true);
});

const raw = (id: string, extra: object = {}) =>
  ({
    id,
    part: 7,
    question_number: 1,
    question_text: id,
    option_a: "a",
    option_b: "b",
    option_c: "c",
    option_d: "d",
    correct_answer: "A",
    explanation_vi: null,
    test_id: "t1",
    ...extra,
  }) as never;
it("merges v2 passages and groups one passage per test", () => {
  const questions = mergeLevelPassages({
    questions: [
      raw("q1", { passage_id: "p1" }),
      raw("q2", { passage_id: "p1" }),
      raw("q3", { passage_id: "p1", test_id: "t2" }),
      raw("q4"),
    ],
    passages: {
      p1: {
        passage_text: "<p>Memo</p>",
        transcript: null as never,
        format_status: "done",
        passage_text_vi_html: "<p>Bản ghi nhớ</p>",
      },
    },
  });
  expect(questions[0].passage_text).toBe("<p>Memo</p>");
  const groups = buildPracticeGroups(questions, { level: true });
  expect(groups.map((g) => g.id)).toEqual([
    "level:t1:p1",
    "level:t2:p1",
    "question:q4",
  ]);
  expect(groups[0].questions.map((q) => q.id)).toEqual(["q1", "q2"]);
  expect(groups[0].passages).toEqual(["<p>Memo</p>"]);
  expect(groups[0].translation).toBe("<p>Bản ghi nhớ</p>");
});
it("keeps at most three questions on one Part 3 recording", () => {
  const groups = buildPracticeGroups(
    ["a", "b", "c", "d"].map((id) =>
      raw(id, { part: 3, audio_url: "https://x/a.mp3" }),
    ),
  );
  expect(groups.map((g) => g.questions.length)).toEqual([3, 1]);
  expect(new Set(groups.map((g) => g.id)).size).toBe(2);
});
it("labels retries so they never count as an official Level", () => {
  expect(
    practiceMetadata({ wrongSource: null, part: 5, level: 2, parts: [5] }),
  ).toEqual({
    source: "level_practice",
    is_wrong_retry: false,
    selected_parts: [5],
    selected_part: 5,
    selected_level: 2,
  });
  expect(
    practiceMetadata({ wrongSource: "test", testId: "t1", parts: [5, 6] }),
  ).toMatchObject({
    source: "wrong_practice",
    is_wrong_retry: true,
    wrong_source: "test",
  });
  expect(
    practiceMetadata({ wrongSource: null, testId: "t1", parts: [1] }),
  ).toMatchObject({ source: "test_practice" });
  const retry = { ...attempt, metadata: { source: "wrong_practice" } };
  expect(levelAttempt(retry)).toBeNull();
  expect(
    levelAttempt({
      ...attempt,
      totalQuestions: 10,
      answeredQuestions: 10,
      correctAnswers: 7,
      metadata: { source: "level_practice" },
    }),
  ).toEqual({ part: 5, level: 2, passed: true });
  expect(
    levelAttempt({
      ...attempt,
      totalQuestions: 10,
      answeredQuestions: 9,
      correctAnswers: 9,
      metadata: { source: "level_practice" },
    })?.passed,
  ).toBe(false);
});
it("queues answers in batches of 50 with one attempt id and keeps them after a failure", async () => {
  const queue = createActivityQueue(() => ({
    attemptId: "run-1",
    sourceType: "level",
    level: 2,
  }));
  for (let i = 0; i < 51; i++) queue.add(`q-${i}`, "B");
  mockApi.mockRejectedValueOnce(new Error("offline"));
  expect(await queue.flush()).toBe(false);
  expect(queue.size()).toBe(51);
  mockApi.mockResolvedValue({});
  expect(await queue.flush()).toBe(true);
  expect(queue.size()).toBe(0);
  const sent = mockApi.mock.calls
    .slice(1)
    .map(([, i]) => JSON.parse(String(i?.body)));
  expect(sent.map((b) => b.answers.length)).toEqual([50, 1]);
  expect(sent.every((b) => b.attemptId === "run-1" && b.level === 2)).toBe(
    true,
  );
});
