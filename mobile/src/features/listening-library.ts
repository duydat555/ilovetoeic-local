// Pure helpers of the listening library (no React). Rules follow
// client/src/components/listening/library/libraryLogic.ts.
import type { ListeningSet } from "../../../packages/shared/src/types";

export type SkillKey = "shadowing" | "dictation" | "choose" | "copy" | "full";
export const SKILLS: {
  key: SkillKey;
  mode: string;
  label: string;
}[] = [
  { key: "shadowing", mode: "shadowing", label: "Shadowing" },
  { key: "dictation", mode: "dictation", label: "Nghe chép" },
  { key: "choose", mode: "mean_select", label: "Chọn đáp án" },
  { key: "copy", mode: "transcribe", label: "Chép câu" },
  { key: "full", mode: "listen_full", label: "Nghe cả bài" },
];
const SKILL_KEYS = SKILLS.map((s) => s.key) as string[];
export const isSkillKey = (v: unknown): v is SkillKey =>
  typeof v === "string" && SKILL_KEYS.includes(v);
export const skillInfo = (key: SkillKey) =>
  SKILLS.find((s) => s.key === key) as (typeof SKILLS)[number];

/** Skills a learner can pick: Shadowing needs the AI voice feature. */
export const availableSkills = (aiVoice: boolean) =>
  SKILLS.filter((s) => s.key !== "shadowing" || aiVoice);

export const skillStorageKey = (userId?: string | null) =>
  `listening-library-skill:${userId || "guest"}`;

/** A stored skill that is no longer available (e.g. Shadowing without AI voice) counts as "no choice". */
export const resolveSkill = (
  stored: unknown,
  aiVoice: boolean,
): SkillKey | null =>
  isSkillKey(stored) && (stored !== "shadowing" || aiVoice) ? stored : null;

type SetLike = Pick<ListeningSet, "id"> &
  Partial<
    Pick<
      ListeningSet,
      | "part"
      | "kind"
      | "hasVideo"
      | "modeProgress"
      | "lastMode"
      | "completionRate"
      | "shadowingRate"
      | "difficulty"
      | "needsReview"
      | "weakCount"
    >
  >;

export const kindOf = (set: SetLike): "ets" | "video" | "podcast" | "other" => {
  const k = set.kind;
  if (k === "ets" || k === "video" || k === "podcast" || k === "other")
    return k;
  if (set.hasVideo) return "video";
  if (set.id.startsWith("studio-")) return "podcast";
  if (/^set-.*-t\d+-p\d+/.test(set.id)) return "ets";
  return "other";
};

/** 1-4 for ETS lessons. `part` may be "Part 3", 3 or missing (taken from the `-pN` suffix). */
export const partNumberOf = (set: SetLike): number | null => {
  const raw = set.part as unknown;
  if (typeof raw === "number" && raw >= 1 && raw <= 4) return raw;
  if (typeof raw === "string") {
    const m = /([1-4])/.exec(raw);
    const t = raw.trim();
    if (m && (/^part/i.test(t) || /^[1-4]$/.test(t))) return Number(m[1]);
  }
  const m = /-p([1-4])(?:\D|$)/.exec(set.id);
  return m ? Number(m[1]) : null;
};

const PART_REC: Record<number, SkillKey> = {
  1: "choose",
  2: "shadowing",
  3: "dictation",
  4: "full",
};
export const recommendedSkill = (set: SetLike, aiVoice = true): SkillKey => {
  const kind = kindOf(set);
  const part = partNumberOf(set);
  const rec: SkillKey =
    kind === "podcast"
      ? "full"
      : kind === "ets" && part
        ? PART_REC[part]
        : "shadowing";
  return rec === "shadowing" && !aiVoice ? "dictation" : rec;
};

const SKILL_ORDER: SkillKey[] = [
  "shadowing",
  "dictation",
  "choose",
  "copy",
  "full",
];
const rateOf = (set: SetLike, skill: SkillKey | null): number => {
  const mp = set.modeProgress;
  const seg = SKILL_ORDER.map((k) => {
    const r = mp?.[k]?.rate;
    return typeof r === "number" && Number.isFinite(r)
      ? Math.max(0, Math.min(1, r)) * 100
      : 0;
  });
  if (!mp) {
    seg[0] = Math.max(0, Math.min(100, set.shadowingRate ?? 0));
    seg[1] = Math.max(0, Math.min(100, set.completionRate ?? 0));
  }
  if (skill) return seg[SKILL_ORDER.indexOf(skill)];
  return seg.reduce((a, b) => a + b, 0) / seg.length;
};

const LESSON_MODE_VALUES = [
  "shadowing",
  "dictation",
  "watch",
  "mean_select",
  "word_select",
  "listen_check",
  "transcribe",
  "listen_full",
];
/** Mode the lesson opens in: the chosen skill, else (for started lessons) the last mode, else the recommendation. */
export const lessonMode = (
  set: SetLike,
  skill: SkillKey | null,
  aiVoice = true,
): string => {
  if (skill) return skillInfo(skill).mode;
  if (
    set.lastMode &&
    LESSON_MODE_VALUES.includes(set.lastMode) &&
    rateOf(set, null) > 0 &&
    (set.lastMode !== "shadowing" || aiVoice)
  )
    return set.lastMode;
  return skillInfo(recommendedSkill(set, aiVoice)).mode;
};

/* ---------------- list filters ---------------- */

export type LibraryKind = "all" | "ets" | "podcast" | "video";
export type LibraryStatus = "all" | "learning" | "new" | "done" | "review";
export type LibrarySort = "suggested" | "recent" | "difficulty" | "title";
export type LibraryFilters = {
  page: number;
  search: string;
  kind: LibraryKind;
  status: LibraryStatus;
  sort: LibrarySort;
  /** 0 = every part (ETS only). */
  part: number;
  /** null = every ETS test. */
  test: number | null;
  /** "all" or a category id. */
  category: string;
};
export const defaultFilters: LibraryFilters = {
  page: 1,
  search: "",
  kind: "all",
  status: "all",
  sort: "suggested",
  part: 0,
  test: null,
  category: "all",
};

/**
 * Applies a filter change. Any change except paging returns to page 1; Part and test belong to
 * ETS lessons only, so leaving ETS clears them.
 */
export const patchFilters = (
  current: LibraryFilters,
  patch: Partial<LibraryFilters>,
): LibraryFilters => {
  const next: LibraryFilters = { ...current, ...patch };
  if (!("page" in patch)) next.page = 1;
  if (next.kind !== "ets") {
    next.part = 0;
    next.test = null;
  }
  return next;
};

/** Guests have no progress, so they never filter by status. */
export const sanitizeForGuest = (f: LibraryFilters): LibraryFilters =>
  f.status === "all" ? f : { ...f, status: "all" };

export type SetsParams = {
  page: number;
  pageSize?: number;
  search?: string;
  kind?: string;
  status?: string;
  sort?: string;
  categoryId?: string;
  testNumber?: number | null;
  part?: number;
};
export const filtersToParams = (f: LibraryFilters): SetsParams => ({
  page: f.page,
  search: f.search,
  kind: f.kind,
  status: f.status,
  sort: f.sort,
  categoryId: f.category,
  testNumber: f.test,
  part: f.part,
});

export const buildSetsQuery = (p: SetsParams): string => {
  const q = new URLSearchParams({
    page: String(Math.max(1, p.page)),
    page_size: String(Math.max(1, Math.min(100, p.pageSize ?? 20))),
  });
  if (p.search?.trim()) q.set("search", p.search.trim());
  if (p.kind && p.kind !== "all") q.set("kind", p.kind);
  if (p.status && p.status !== "all") q.set("status", p.status);
  if (p.sort) q.set("sort", p.sort);
  if (p.categoryId && p.categoryId !== "all")
    q.set("category_id", p.categoryId);
  if (p.testNumber) q.set("test_number", String(p.testNumber));
  if (p.part && p.part >= 1 && p.part <= 4) q.set("part", `Part ${p.part}`);
  return q.toString();
};

/* ---------------- random mix ---------------- */

export const MIX_COUNT = 4;
const MIX_EXCLUDE_CAP = 60;
/** Ids to exclude on the next reroll: everything already shown, newest last, bounded for the URL. */
export const nextExclude = (seen: string[], shown: string[]): string[] => {
  const out = [...seen];
  for (const id of shown) if (!out.includes(id)) out.push(id);
  return out.slice(-MIX_EXCLUDE_CAP);
};
export const buildMixQuery = (exclude: string[], count = MIX_COUNT) => {
  const q = new URLSearchParams({ count: String(count), video_ratio: "0.5" });
  if (exclude.length) q.set("exclude_ids", exclude.join(","));
  return q.toString();
};

/* ---------------- notes ---------------- */

export const NOTES_SET_LIMIT = 20;
export const noteCountOf = (set: { noteCount?: number; notesCount?: number }) =>
  set.noteCount ?? set.notesCount ?? 0;
export const setsWithNotes = <
  T extends { noteCount?: number; notesCount?: number },
>(
  sets: T[],
  limit = NOTES_SET_LIMIT,
): T[] => sets.filter((s) => noteCountOf(s) > 0).slice(0, limit);

export const DIFFICULTY_LABEL: Record<string, string> = {
  easy: "Dễ",
  medium: "Vừa",
  hard: "Khó",
};
export const difficultyLabel = (d?: string | null) =>
  (d && DIFFICULTY_LABEL[d]) || "";

export const reviewLabel = (set: { weakCount?: number }) =>
  (set.weakCount ?? 0) > 0 ? `${set.weakCount} câu cần ôn` : "Cần ôn";
