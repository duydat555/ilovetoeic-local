import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GrammarMode, GrammarQuestion } from "../services/grammar";

/** Per-account grammar progress kept on this device (same shape as the web). */
export interface GrammarWrongAnswer {
  question: GrammarQuestion;
  selectedAnswer: string;
  answeredAt: string;
}
export interface GrammarProgress {
  /** membership_id -> chosen letter */
  answers: Record<string, string>;
  /** question_id -> last wrong answer */
  wrongAnswers: Record<string, GrammarWrongAnswer>;
}
export interface GrammarWrongSection {
  key: string;
  mode: GrammarMode;
  label: string;
  parentLabel?: string;
  count: number;
}

export const emptyProgress = (): GrammarProgress => ({
  answers: {},
  wrongAnswers: {},
});
export const progressKey = (userId: string) => `grammar-progress:${userId}`;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Parses stored text. `null` means nothing stored yet. Anything that is not a
 * JSON object is "unreadable": callers must never overwrite it.
 */
export function parseProgress(
  raw: string | null,
): { ok: true; progress: GrammarProgress } | { ok: false } {
  if (raw === null || raw === "")
    return { ok: true, progress: emptyProgress() };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (!isRecord(parsed)) return { ok: false };
  const answers: Record<string, string> = {};
  if (isRecord(parsed.answers))
    for (const [k, v] of Object.entries(parsed.answers))
      if (typeof v === "string") answers[k] = v;
  const wrongAnswers: Record<string, GrammarWrongAnswer> = {};
  if (isRecord(parsed.wrongAnswers))
    for (const [k, v] of Object.entries(parsed.wrongAnswers)) {
      if (
        isRecord(v) &&
        isRecord(v.question) &&
        typeof v.question.membership_id === "string"
      )
        wrongAnswers[k] = {
          question: v.question as unknown as GrammarQuestion,
          selectedAnswer: String(v.selectedAnswer ?? ""),
          answeredAt: String(v.answeredAt ?? ""),
        };
    }
  return { ok: true, progress: { answers, wrongAnswers } };
}

/** Records one checked answer: a right answer clears the question from the wrong list. */
export function recordAnswer(
  progress: GrammarProgress,
  question: GrammarQuestion,
  answer: string,
  now = new Date().toISOString(),
): GrammarProgress {
  const wrongAnswers = { ...progress.wrongAnswers };
  const right =
    answer.trim().toUpperCase() ===
    (question.correct_answer || "").trim().toUpperCase();
  if (right) delete wrongAnswers[question.question_id];
  else
    wrongAnswers[question.question_id] = {
      question,
      selectedAnswer: answer,
      answeredAt: now,
    };
  return {
    answers: { ...progress.answers, [question.membership_id]: answer },
    wrongAnswers,
  };
}

/** Where a wrong question belongs: sub-topic / test, with its parent for context. */
export function sectionIdentity(question: GrammarQuestion) {
  if (question.source_mode === "topic") {
    const parent = question.topic_name_vi || "Chuyên đề khác";
    const label = question.subtopic_name_vi || parent;
    const id =
      question.subtopic_id || question.topic_id || `${parent}:${label}`;
    return {
      key: `topic:${id}`,
      mode: "topic" as GrammarMode,
      label,
      parentLabel: label === parent ? undefined : parent,
    };
  }
  if (question.source_mode === "bank") {
    const parent = question.bank_set_name || "Bộ đề khác";
    const label = question.test_name || parent;
    const id = question.test_id || question.bank_set_id || `${parent}:${label}`;
    return {
      key: `bank:${id}`,
      mode: "bank" as GrammarMode,
      label,
      parentLabel: label === parent ? undefined : parent,
    };
  }
  const label = question.difficulty_name_vi || "Độ khó khác";
  return {
    key: `difficulty:${question.difficulty_level ?? label}`,
    mode: "difficulty" as GrammarMode,
    label,
    parentLabel: undefined,
  };
}

export function wrongSections(
  progress: GrammarProgress,
): Record<GrammarMode, GrammarWrongSection[]> {
  const out: Record<GrammarMode, Map<string, GrammarWrongSection>> = {
    topic: new Map(),
    bank: new Map(),
    difficulty: new Map(),
  };
  for (const { question } of Object.values(progress.wrongAnswers)) {
    const id = sectionIdentity(question);
    const found = out[id.mode].get(id.key);
    if (found) found.count += 1;
    else out[id.mode].set(id.key, { ...id, count: 1 });
  }
  const sorted = (m: Map<string, GrammarWrongSection>) =>
    [...m.values()].sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, "vi"),
    );
  return {
    topic: sorted(out.topic),
    bank: sorted(out.bank),
    difficulty: sorted(out.difficulty),
  };
}

/** Stored wrong questions of one section, most recent mistake first. */
export function wrongQuestionsFor(
  progress: GrammarProgress,
  sectionKey: string,
): GrammarQuestion[] {
  return Object.values(progress.wrongAnswers)
    .filter((w) => sectionIdentity(w.question).key === sectionKey)
    .sort((a, b) => b.answeredAt.localeCompare(a.answeredAt))
    .map((w) => w.question);
}

export const wrongCount = (progress: GrammarProgress) =>
  Object.keys(progress.wrongAnswers).length;

export type NavigatorStatus = "unanswered" | "correct" | "wrong";
export function questionStatus(
  question: Pick<GrammarQuestion, "membership_id" | "correct_answer">,
  answers: Record<string, string>,
): NavigatorStatus {
  const a = answers[question.membership_id];
  if (!a) return "unanswered";
  return a.trim().toUpperCase() ===
    (question.correct_answer || "").trim().toUpperCase()
    ? "correct"
    : "wrong";
}

/* ---------- storage ---------- */

let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

export type LoadResult =
  | { ok: true; progress: GrammarProgress }
  | { ok: false; reason: "unreadable" | "storage" };

export async function loadProgress(userId: string): Promise<LoadResult> {
  try {
    const parsed = parseProgress(
      await AsyncStorage.getItem(progressKey(userId)),
    );
    return parsed.ok ? parsed : { ok: false, reason: "unreadable" };
  } catch {
    return { ok: false, reason: "storage" };
  }
}

/**
 * Read-modify-write, serialised. Never writes when the stored value cannot be read.
 */
export function updateProgress(
  userId: string,
  change: (p: GrammarProgress) => GrammarProgress,
): Promise<LoadResult> {
  const run = async (): Promise<LoadResult> => {
    const current = await loadProgress(userId);
    if (!current.ok) return current;
    const next = change(current.progress);
    try {
      await AsyncStorage.setItem(progressKey(userId), JSON.stringify(next));
    } catch {
      return { ok: false, reason: "storage" };
    }
    listeners.forEach((fn) => fn());
    return { ok: true, progress: next };
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

/** Explicit "delete history": replaces readable data only. */
export const clearProgress = (userId: string) =>
  updateProgress(userId, () => emptyProgress());

export const PROGRESS_WARNING =
  "Chưa đọc được dữ liệu luyện tập đã lưu trên máy này nên câu sai sẽ chưa được ghi lại. Dữ liệu cũ vẫn được giữ nguyên.";

export function useGrammarProgress(userId: string | undefined) {
  const [state, setState] = useState<{
    loading: boolean;
    progress: GrammarProgress;
    warning: string;
  }>({ loading: !!userId, progress: emptyProgress(), warning: "" });
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    const r = userId ? await loadProgress(userId) : null;
    if (!alive.current) return;
    setState({
      loading: false,
      progress: r?.ok ? r.progress : emptyProgress(),
      warning: r && !r.ok ? PROGRESS_WARNING : "",
    });
  }, [userId]);
  useEffect(() => {
    alive.current = true;
    void refresh();
    listeners.add(refresh);
    return () => {
      alive.current = false;
      listeners.delete(refresh);
    };
  }, [refresh]);
  return { ...state, refresh };
}
