import type { QueryClient } from "@tanstack/react-query";
import { api } from "../core/api";
import type { StudyAttempt } from "../../../packages/shared/src/types";
export interface LevelStats {
  parts: { part: number; max_level: number }[];
  average_level: number | null;
}
export interface WrongQuestion {
  questionId: string;
  part: number;
  level: number | null;
  testId: string | null;
  wrongCount: number;
  testName?: string | null;
}
export interface WrongFilter {
  part?: number;
  level?: number;
  testId?: string;
}
const wrongQuery = (source: "level" | "test", filter: WrongFilter = {}) => {
  const params = new URLSearchParams({ source_type: source });
  if (filter.testId) params.set("test_id", filter.testId);
  if (filter.part) params.set("part", String(filter.part));
  if (filter.level) params.set("level", String(filter.level));
  return `/wrong-questions?${params.toString()}`;
};
export const practiceProgress = {
  levels: () => api<LevelStats>("/practice-by-level/stats"),
  attempts: () =>
    api<{ data: StudyAttempt[] }>("/study-attempts").then((r) => r.data),
  wrong: () =>
    api<{ data: WrongQuestion[] }>("/wrong-questions?source_type=level").then(
      (r) => r.data,
    ),
  wrongList: (source: "level" | "test", filter?: WrongFilter) =>
    api<{ data: WrongQuestion[] }>(wrongQuery(source, filter)).then(
      (r) => r.data ?? [],
    ),
  /** Server rule: "level" needs part and level, "test" needs a test id or "all". */
  clearWrong: (source: "level" | "test", filter: WrongFilter) =>
    api(wrongQuery(source, filter), { method: "DELETE" }),
  clear: (part: number, level: number) =>
    api(`/study-attempts?source_type=level&part=${part}&level=${level}`, {
      method: "DELETE",
    }),
};
/** Every screen that shows practice results, wrong answers or Level progress. */
export const PRACTICE_QUERY_KEYS = [
  "level-stats",
  "attempts",
  "wrong",
  "wrong-level",
  "dashboard-listening-wrong",
  "summary",
  "practice-summary",
  "level-info",
  "level",
] as const;
export function invalidatePracticeProgress(cache: QueryClient) {
  return Promise.all(
    PRACTICE_QUERY_KEYS.map((key) =>
      cache.invalidateQueries({ queryKey: [key] }),
    ),
  );
}
/** Counts wrong Level answers per `part:level`. */
export function wrongCounts(items: WrongQuestion[] | undefined) {
  const counts: Record<string, number> = {};
  for (const item of items ?? [])
    if (item.level != null) {
      const key = `${item.part}:${item.level}`;
      counts[key] = (counts[key] || 0) + 1;
    }
  return counts;
}
