import { it, expect } from "@jest/globals";
import {
  attemptBreakdown,
  buildExamGroups,
  examMinutes,
  historyStats,
  isFullAttempt,
  isFullExam,
  parseParts,
  remainingSeconds,
  serializeParts,
} from "../src/features/test-scope";
it("uses the same TOEIC section timings as the web", () => {
  expect(examMinutes(parseParts("all"))).toBe(120);
  expect(examMinutes(parseParts("1,2,3,4"))).toBe(45);
  expect(examMinutes(parseParts("5,6,7"))).toBe(75);
  expect(parseParts("7,5,5,8")).toEqual([5, 7]);
});

it("clamps the countdown when two clock readings straddle startup or expiry", () => {
  expect(remainingSeconds(1001, 1000, 4500)).toBe(4500);
  expect(remainingSeconds(1000, 2000, 4500)).toBe(4499);
  expect(remainingSeconds(0, 5000000, 4500)).toBe(0);
});

it("accepts listening/reading aliases and serialises scopes like the web", () => {
  expect(parseParts("listening")).toEqual([1, 2, 3, 4]);
  expect(parseParts("Reading")).toEqual([5, 6, 7]);
  expect(serializeParts([7, 6, 5, 4, 3, 2, 1])).toBe("all");
  expect(serializeParts([5, 3])).toBe("3,5");
});

it("treats only 7 Parts and 200 questions as a full exam", () => {
  expect(isFullExam(parseParts("all"), 200)).toBe(true);
  expect(isFullExam(parseParts("all"), 150)).toBe(false);
  expect(isFullExam(parseParts("1,2,3,4"), 200)).toBe(false);
});

it("groups passage and Part 3 recordings so shared media is shown once", () => {
  const q = (id: string, n: number, part: number, extra = {}) =>
    ({ id, question_number: n, part, ...extra }) as never;
  const groups = buildExamGroups([
    q("a", 1, 1, { audio_url: "1.mp3" }),
    q("b", 32, 3, { audio_url: "c.mp3" }),
    q("c", 33, 3, { audio_url: "c.mp3" }),
    q("d", 34, 3, { audio_url: "c.mp3" }),
    q("e", 35, 3, { audio_url: "c.mp3" }),
    q("f", 147, 7, { passage_id: "p9", passage_text: "<p>Memo</p>" }),
    q("g", 148, 7, { passage_id: "p9", passage_text: "<p>Memo</p>" }),
  ]);
  expect(groups.map((g) => g.questions.map((x) => x.id))).toEqual([
    ["a"],
    ["b", "c", "d"],
    ["e"],
    ["f", "g"],
  ]);
  expect(groups[3].passages).toEqual(["<p>Memo</p>"]);
});

it("reads per-Part rows from metadata and summarises history from stored scores", () => {
  const base = {
    userId: "u1",
    answeredQuestions: 0,
    correctAnswers: 0,
    timeSpentSeconds: 0,
    answers: {},
    questionIds: [],
    completedAt: "",
  };
  const full = {
    ...base,
    id: "f",
    mode: "exam" as const,
    totalQuestions: 200,
    accuracyRate: 80,
    totalScore: 800,
    listeningScore: 420,
    readingScore: 380,
    metadata: { is_partial: false, selected_parts: [1, 2, 3, 4, 5, 6, 7] },
  };
  const partial = {
    ...base,
    id: "p",
    mode: "exam" as const,
    totalQuestions: 100,
    accuracyRate: 40,
    totalScore: 0,
    metadata: {
      is_partial: true,
      part_breakdown: [{ part: "Part 5", correct: 20, total: 30 }],
    },
  };
  expect(attemptBreakdown(partial)).toEqual([
    { part: 5, correct: 20, total: 30 },
  ]);
  expect(isFullAttempt(full)).toBe(true);
  expect(isFullAttempt(partial)).toBe(false);
  expect(historyStats([full, partial])).toEqual({
    count: 2,
    best: 800,
    bestListening: 420,
    bestReading: 380,
    average: 800,
    accuracy: 60,
  });
});
