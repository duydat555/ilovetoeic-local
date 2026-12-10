import { api as authFetch } from "../core/api";
import { exportFile } from "./files";

export type ActivityKey =
  | "practice_level"
  | "mock_test"
  | "listening"
  | "vocabulary"
  | "flashcards"
  | "grammar"
  | "speaking"
  | "writing"
  | "voice"
  | "custom";
export type SessionStatus = "planned" | "done" | "skipped";

// Ids are UUID strings on the server (`study_sessions.id`, `study_plans.id`).
export interface ScheduleSession {
  id: string;
  planId: string | null;
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  activityLabel: string;
  part: number | null;
  level: number | null;
  title: string;
  note: string;
  status: SessionStatus;
  autoCompleted: boolean;
  link: string;
}

export interface SessionInput {
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  part?: number | null;
  level?: number | null;
  title: string;
  note: string;
}

export interface ActivePlan {
  id: string;
  title: string;
  goal: string;
  summary: string;
  startDate: string;
  endDate: string;
  source: string;
}

export interface WeekData {
  start: string;
  end: string;
  sessions: ScheduleSession[];
  completion: { done: number; total: number; rate: number };
  activePlan: ActivePlan | null;
  suggestAdjust: boolean;
}

export interface SessionSnapshot {
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  part: number | null;
  level: number | null;
  title: string;
  note: string;
}

export type ChangeAction =
  "move" | "shorten" | "extend" | "replace" | "remove" | "add";

export interface AdjustChange {
  action: ChangeAction;
  sessionId: string | null;
  before: SessionSnapshot | null;
  after: SessionSnapshot | null;
  reason: string;
}

export interface AdjustPreview {
  weekStart: string;
  summary: string;
  changes: AdjustChange[];
}

export const ACTIVITY_OPTIONS: readonly {
  value: ActivityKey;
  label: string;
}[] = [
  { value: "practice_level", label: "Luyện theo Level" },
  { value: "mock_test", label: "Thi thử" },
  { value: "listening", label: "Luyện nghe" },
  { value: "vocabulary", label: "Từ vựng" },
  { value: "flashcards", label: "Thẻ ôn câu sai" },
  { value: "grammar", label: "Ngữ pháp" },
  { value: "speaking", label: "Luyện nói" },
  { value: "writing", label: "Luyện viết" },
  { value: "voice", label: "Trò chuyện AI" },
  { value: "custom", label: "Tự đặt" },
];
export const activityLabel = (key: string) =>
  ACTIVITY_OPTIONS.find((o) => o.value === key)?.label ?? "Buổi học";

export const ACTION_LABELS: Record<ChangeAction, string> = {
  move: "Dời lịch",
  shorten: "Rút ngắn",
  extend: "Kéo dài",
  replace: "Thay buổi",
  remove: "Bỏ buổi",
  add: "Thêm buổi",
};

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const scheduleService = {
  getWeek: (start: string) =>
    authFetch<WeekData>(`/schedule/week?start=${encodeURIComponent(start)}`),
  createSession: (input: SessionInput) =>
    authFetch<ScheduleSession>("/schedule/sessions", json("POST", input)),
  updateSession: (
    id: string,
    patch: Partial<SessionInput> & { status?: SessionStatus },
  ) =>
    authFetch<ScheduleSession>(
      `/schedule/sessions/${id}`,
      json("PATCH", patch),
    ),
  deleteSession: (id: string) =>
    authFetch<{ ok: boolean }>(`/schedule/sessions/${id}`, {
      method: "DELETE",
    }),
  adjust: (weekStart?: string) =>
    authFetch<AdjustPreview>(
      "/schedule/adjust",
      json("POST", weekStart ? { weekStart } : {}),
    ),
  applyAdjust: (
    changes: {
      action: ChangeAction;
      sessionId: string | null;
      after: SessionSnapshot | null;
    }[],
  ) =>
    authFetch<{ applied: number }>(
      "/schedule/adjust/apply",
      json("POST", { changes }),
    ),
  /** Archives the plan; its future planned sessions are removed, past/done ones stay. */
  deletePlan: (id: string) =>
    authFetch<{ ok: boolean }>(`/schedule/plans/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  listPlans: () =>
    authFetch<{
      plans: (ActivePlan & {
        status: "active" | "archived";
        sessions: number;
        createdAt: string;
      })[];
    }>("/schedule/plans"),
  /** Today .. +8 weeks as an .ics file, handed to the share sheet. */
  exportIcs: () =>
    exportFile(
      "/schedule/export.ics",
      "ilovetoeic-lich-hoc.ics",
      "text/calendar",
    ),
};
