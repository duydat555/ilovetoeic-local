import type { RawQuestion } from "../services/learning";
import type { StudyAttempt } from "../../../packages/shared/src/types";

export const TEST_PARTS = [1, 2, 3, 4, 5, 6, 7] as const;
export const LISTENING_PARTS = [1, 2, 3, 4] as const;
export const READING_PARTS = [5, 6, 7] as const;
/** A full TOEIC test: all seven Parts and 200 questions (web `isPartial`). */
export const FULL_TEST_QUESTIONS = 200;
/** In a full test the Listening section closes after 45 minutes. */
export const LISTENING_SECONDS = 45 * 60;
const durations: Record<number, number> = {
  1: 5,
  2: 10,
  3: 17,
  4: 13,
  5: 20,
  6: 10,
  7: 45,
};
/** Part scope from a route param: `all`, `listening`, `reading` or `1,5,7`
 *  (web `parseTestPartScope`). Invalid input means the whole test. */
export function parseParts(raw?: string | null) {
  const normalized = (raw || "all").trim().toLowerCase();
  if (normalized === "all") return [...TEST_PARTS];
  if (normalized === "listening") return [...LISTENING_PARTS];
  if (normalized === "reading") return [...READING_PARTS];
  const parts = [...new Set(normalized.split(",").map(Number))]
    .filter((p) => Number.isInteger(p) && p >= 1 && p <= 7)
    .sort((a, b) => a - b);
  return parts.length ? parts : [...TEST_PARTS];
}
/** Stable scope text for keys (web `serializeTestPartScope`). */
export function serializeParts(parts: readonly number[]) {
  const normalized = parseParts(parts.join(","));
  return normalized.length === TEST_PARTS.length ? "all" : normalized.join(",");
}
export function examMinutes(parts: readonly number[]) {
  return parts.reduce((sum, p) => sum + (durations[p] || 0), 0);
}
export function scopeLabel(parts: readonly number[]) {
  return parts.length === 7
    ? "Toàn bộ đề"
    : parts.join(",") === "1,2,3,4"
      ? "Chỉ Listening"
      : parts.join(",") === "5,6,7"
        ? "Chỉ Reading"
        : parts.map((p) => "Part " + p).join(", ");
}
/** Only a complete 7-Part, 200-question exam has a total TOEIC score. */
export function isFullExam(parts: readonly number[], questionCount: number) {
  return parts.length === 7 && questionCount === FULL_TEST_QUESTIONS;
}

export function remainingSeconds(
  started: number,
  now: number,
  duration: number,
) {
  return Math.max(
    0,
    duration - Math.max(0, Math.floor((now - started) / 1000)),
  );
}

export type ExamGroup = {
  id: string;
  part: number;
  questions: RawQuestion[];
  audioUrl?: string;
  imageUrl?: string;
  passages: string[];
};
const plain = (value?: string | null) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Same grouping signal as the web `buildPracticeGroups`: passage id, then
 *  shared passage text, then up to three Part 3/4 questions on one recording.
 *  Shared audio, image and passage are shown once per group. */
export function buildExamGroups(questions: readonly RawQuestion[]) {
  const sorted = [...questions].sort(
    (a, b) => a.question_number - b.question_number,
  );
  const groups: ExamGroup[] = [];
  for (const question of sorted) {
    const passageId = (question as { passage_id?: string | null }).passage_id;
    const text = plain(question.passage_text);
    const key = passageId
      ? `passage:${passageId}`
      : text
        ? `passage-text:${text}`
        : (question.part === 3 || question.part === 4) && question.audio_url
          ? `audio:${question.audio_url}`
          : `question:${question.id}`;
    const previous = groups[groups.length - 1];
    const audioOnly = key.startsWith("audio:");
    const base = previous?.id.replace(/#\d+$/, "");
    if (
      previous &&
      base === key &&
      (!audioOnly || previous.questions.length < 3)
    ) {
      previous.questions.push(question);
      previous.audioUrl ||= question.audio_url;
      previous.imageUrl ||= question.image_url;
      continue;
    }
    groups.push({
      id: base === key ? `${key}#${groups.length}` : key,
      part: question.part,
      questions: [question],
      audioUrl: question.audio_url,
      imageUrl: question.image_url,
      passages: [
        question.passage_text,
        question.passage_text_2,
        question.passage_text_3,
      ].filter((p): p is string => !!plain(p)),
    });
  }
  return groups;
}

export type PartBreakdown = { part: number; correct: number; total: number };
type GradedResult = {
  part: number;
  is_correct: boolean;
  user_answer?: string | null;
};
/** Per-Part counts from the answers the server graded (no scoring here). */
export function breakdownFromResults(results: readonly GradedResult[]) {
  const map = new Map<
    number,
    {
      part: number;
      total: number;
      answered: number;
      correct: number;
      wrong: number;
      skipped: number;
    }
  >();
  for (const r of results) {
    const row = map.get(r.part) || {
      part: r.part,
      total: 0,
      answered: 0,
      correct: 0,
      wrong: 0,
      skipped: 0,
    };
    row.total += 1;
    if (!r.user_answer) row.skipped += 1;
    else {
      row.answered += 1;
      if (r.is_correct) row.correct += 1;
      else row.wrong += 1;
    }
    map.set(r.part, row);
  }
  return [...map.values()].sort((a, b) => a.part - b.part);
}
/** Per-Part rows saved with an attempt: `partStats`, else
 *  `metadata.part_breakdown` (`{part:"Part 5", correct, total}`). */
export function attemptBreakdown(
  attempt?: StudyAttempt | null,
): PartBreakdown[] {
  if (!attempt) return [];
  const stats = attempt.partStats?.length
    ? attempt.partStats
    : Array.isArray(attempt.metadata?.partStats)
      ? (attempt.metadata.partStats as PartBreakdown[])
      : null;
  if (stats)
    return stats.map((s) => ({
      part: Number(s.part),
      correct: Number(s.correct) || 0,
      total: Number(s.total) || 0,
    }));
  const raw = attempt.metadata?.part_breakdown;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row: { part?: unknown; correct?: unknown; total?: unknown }) => ({
      part: Number(String(row?.part ?? "").replace(/\D/g, "")),
      correct: Number(row?.correct) || 0,
      total: Number(row?.total) || 0,
    }))
    .filter((row) => row.part >= 1 && row.part <= 7);
}
/** Parts covered by a saved attempt. */
export function attemptParts(attempt: StudyAttempt) {
  const selected = attempt.metadata?.selected_parts;
  if (Array.isArray(selected) && selected.length)
    return parseParts(selected.map(Number).join(","));
  return attempt.part ? [attempt.part] : [...TEST_PARTS];
}
/** A saved complete exam whose total score is a real TOEIC estimate. */
export function isFullAttempt(attempt: StudyAttempt) {
  const partial =
    attempt.metadata?.is_partial === true ||
    attempt.metadata?.isPartial === true;
  return (
    attempt.mode === "exam" &&
    !partial &&
    attempt.totalQuestions === FULL_TEST_QUESTIONS &&
    attemptParts(attempt).length === 7 &&
    (attempt.totalScore || 0) > 0
  );
}
/** History summary from the scores the server already stored. */
export function historyStats(attempts: readonly StudyAttempt[]) {
  const full = attempts.filter(isFullAttempt);
  const best = full.reduce<StudyAttempt | null>(
    (top, a) => (!top || (a.totalScore || 0) > (top.totalScore || 0) ? a : top),
    null,
  );
  return {
    count: attempts.length,
    best: best?.totalScore || 0,
    bestListening: best?.listeningScore || 0,
    bestReading: best?.readingScore || 0,
    average: full.length
      ? Math.round(
          full.reduce((sum, a) => sum + (a.totalScore || 0), 0) / full.length,
        )
      : 0,
    accuracy: attempts.length
      ? Math.round(
          attempts.reduce((sum, a) => sum + (a.accuracyRate || 0), 0) /
            attempts.length,
        )
      : 0,
  };
}
export function formatDuration(seconds: number) {
  return seconds < 60 ? "Dưới 1 phút" : `${Math.round(seconds / 60)} phút`;
}
