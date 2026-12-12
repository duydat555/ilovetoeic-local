// Pure helpers for the listening / shadowing library. No React imports (tested with node --test).

export type LibraryStatus = 'all' | 'learning' | 'new' | 'done' | 'review';
export type LibraryLevel = 'all' | 1 | 2 | 3;

export interface LibrarySetLike {
  id: string;
  categoryId: string;
  categoryName?: string;
  title: string;
  description?: string;
  part?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  sentenceCount: number;
  completionRate: number;
  lastSentenceIndex?: number;
  lastStudiedAt?: string | null;
  shadowingRate?: number;
  shadowingSentenceIndex?: number;
  shadowingLastStudiedAt?: string | null;
}

export interface LibraryFilters {
  category: string; // 'all' or a category id
  level: LibraryLevel;
  status: LibraryStatus;
  query: string;
  test: number | null; // ETS test number
  part: string; // 'all' | 'Part 1' ...
}

export const defaultFilters: LibraryFilters = {
  category: 'all',
  level: 'all',
  status: 'all',
  query: '',
  test: null,
  part: 'all',
};

export const LEVEL_LABELS: Record<1 | 2 | 3, string> = { 1: 'Dễ', 2: 'Vừa', 3: 'Khó' };

const REVIEW_AFTER_MS = 3 * 24 * 3600 * 1000;

/** Lowercase, strip Vietnamese diacritics so "phong van" finds "phỏng vấn". */
export const normalizeText = (value: string): string =>
  (value || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    // Punctuation never blocks a match: "hoi dap" finds "Hỏi & Đáp", "part 1" finds "Part 1:".
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const levelOf = (set: Pick<LibrarySetLike, 'difficulty'>): 1 | 2 | 3 =>
  set.difficulty === 'easy' ? 1 : set.difficulty === 'hard' ? 3 : 2;

export const testNumberOf = (setId: string): number | null => {
  const m = /^set-.*-t(\d+)-/.exec(setId);
  return m ? Number(m[1]) : null;
};

const PART_CATEGORY: Record<string, string> = {
  'part1-photographs': 'Part 1',
  'part2-q-and-a': 'Part 2',
  'part3-conversations': 'Part 3',
  'part4-talks': 'Part 4',
};

export const matchesCategory = (set: LibrarySetLike, category: string): boolean => {
  if (!category || category === 'all') return true;
  if (set.categoryId === category) return true;
  const part = PART_CATEGORY[category];
  return Boolean(part && (set.part === part || String(set.part as unknown) === part.replace('Part ', '')));
};

const ts = (value?: string | null): number => {
  if (!value) return 0;
  const n = Date.parse(value);
  return Number.isNaN(n) ? 0 : n;
};

export const lastStudiedOf = (set: LibrarySetLike): number =>
  Math.max(ts(set.lastStudiedAt), ts(set.shadowingLastStudiedAt));

/** The best known progress for a set: Shadowing first, else dictation. */
export const shadowRate = (set: LibrarySetLike): number => Math.max(0, Math.min(100, set.shadowingRate ?? 0));
export const dictationRate = (set: LibrarySetLike): number => Math.max(0, Math.min(100, set.completionRate ?? 0));

export const isInProgress = (set: LibrarySetLike): boolean => {
  const s = shadowRate(set);
  const d = dictationRate(set);
  return (s > 0 && s < 100) || (d > 0 && d < 100);
};

export const isStarted = (set: LibrarySetLike): boolean => shadowRate(set) > 0 || dictationRate(set) > 0;

export const isDone = (set: LibrarySetLike): boolean => shadowRate(set) >= 100 || dictationRate(set) >= 100;

export const needsReview = (set: LibrarySetLike, now: number = Date.now()): boolean => {
  if (!isStarted(set)) return false;
  if (isInProgress(set)) return true;
  const last = lastStudiedOf(set);
  return last > 0 && now - last > REVIEW_AFTER_MS;
};

export const matchesStatus = (set: LibrarySetLike, status: LibraryStatus, now?: number): boolean => {
  switch (status) {
    case 'learning': return isInProgress(set);
    case 'new': return !isStarted(set);
    case 'done': return isDone(set);
    case 'review': return needsReview(set, now);
    default: return true;
  }
};

export const filterSets = <T extends LibrarySetLike>(sets: T[], f: LibraryFilters, now?: number): T[] => {
  const q = normalizeText(f.query);
  return sets.filter((set) => {
    if (!matchesCategory(set, f.category)) return false;
    if (f.level !== 'all' && levelOf(set) !== f.level) return false;
    if (f.test !== null && testNumberOf(set.id) !== f.test) return false;
    if (f.part !== 'all' && set.part !== f.part) return false;
    if (!matchesStatus(set, f.status, now)) return false;
    if (q) {
      const hay = normalizeText(`${set.title} ${set.description ?? ''} ${set.categoryName ?? ''} ${set.part ?? ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
};

/** In-progress sets, most recently studied first. */
export const continueSets = <T extends LibrarySetLike>(sets: T[], limit = 4): T[] =>
  sets
    .filter(isInProgress)
    .sort((a, b) => lastStudiedOf(b) - lastStudiedOf(a))
    .slice(0, limit);

export interface ContinueInfo {
  mode: 'shadowing' | 'dictation';
  rate: number;
  sentenceNumber: number; // 1-based, clamped
}

export const continueInfo = (set: LibrarySetLike): ContinueInfo => {
  const s = shadowRate(set);
  const d = dictationRate(set);
  const shadowActive = s > 0 && s < 100;
  const dictationActive = d > 0 && d < 100;
  const useShadow = shadowActive && (!dictationActive || ts(set.shadowingLastStudiedAt) >= ts(set.lastStudiedAt));
  const idx = useShadow ? set.shadowingSentenceIndex ?? 0 : set.lastSentenceIndex ?? 0;
  const total = Math.max(1, set.sentenceCount);
  return {
    mode: useShadow ? 'shadowing' : 'dictation',
    rate: useShadow ? s : d,
    sentenceNumber: Math.min(total, Math.max(0, idx) + 1),
  };
};

export const doneCount = (rate: number, sentenceCount: number): number =>
  Math.min(sentenceCount, Math.round((rate / 100) * sentenceCount));

export const libraryStats = (sets: LibrarySetLike[]) => ({
  total: sets.length,
  learning: sets.filter(isInProgress).length,
  done: sets.filter(isDone).length,
});

export const hashString = (value: string): number => {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return h;
};

/* ==========================================================================
   Library v2: skills, kinds, per-skill progress, filters, sorting and view models.
   Every v2 field is optional (older servers do not send them), so each helper falls back to the legacy fields.
   ========================================================================== */

export type SkillKey = 'shadowing' | 'dictation' | 'choose' | 'copy' | 'full';
export const SKILL_KEYS: SkillKey[] = ['shadowing', 'dictation', 'choose', 'copy', 'full'];

export interface SkillInfo { key: SkillKey; mode: string; name: string; short: string; desc: string }
export const SKILLS: SkillInfo[] = [
  { key: 'shadowing', mode: 'shadowing', name: 'Shadowing', short: 'Shadowing', desc: 'Nghe rồi nói lại, nhận điểm phát âm từng từ.' },
  { key: 'dictation', mode: 'dictation', name: 'Nghe chép', short: 'Nghe chép', desc: 'Nghe và điền các từ còn thiếu trong câu.' },
  { key: 'choose', mode: 'mean_select', name: 'Nghe & chọn đáp án', short: 'Chọn đáp án', desc: 'Nghe xong chọn nghĩa, chọn từ hoặc đúng/sai.' },
  { key: 'copy', mode: 'transcribe', name: 'Chép cả câu', short: 'Chép cả câu', desc: 'Nghe và gõ lại cả câu, thấy ngay chỗ sai.' },
  { key: 'full', mode: 'listen_full', name: 'Nghe cả bài', short: 'Nghe cả bài', desc: 'Nghe liền mạch, chữ chạy theo từng từ.' },
];
export const skillInfo = (key: SkillKey): SkillInfo => SKILLS.find((s) => s.key === key) as SkillInfo;
export const isSkillKey = (v: unknown): v is SkillKey => typeof v === 'string' && (SKILL_KEYS as string[]).includes(v);

export const LESSON_MODES = ['shadowing', 'dictation', 'watch', 'mean_select', 'word_select', 'listen_check', 'transcribe', 'listen_full'];

/** `studio` = video + podcast together (the "Xem tất cả" link of the video rail). */
export type SourceFilter = 'all' | 'ets' | 'video' | 'podcast' | 'studio';
export type StatusFilter = 'all' | 'new' | 'learning' | 'done' | 'review';
export type SortKey = 'suggested' | 'recent' | 'difficulty' | 'progress' | 'title';

export const PART_INFO = [
  { n: 1, name: 'Mô tả tranh', desc: 'Nhìn ảnh, chọn câu mô tả đúng nhất.', rec: 'choose' as SkillKey },
  { n: 2, name: 'Hỏi & Đáp', desc: 'Nghe một câu hỏi, chọn câu trả lời phù hợp.', rec: 'shadowing' as SkillKey },
  { n: 3, name: 'Đoạn hội thoại', desc: 'Nghe cuộc trò chuyện giữa hai hoặc ba người.', rec: 'dictation' as SkillKey },
  { n: 4, name: 'Bài nói ngắn', desc: 'Nghe thông báo, quảng cáo, bài phát biểu ngắn.', rec: 'full' as SkillKey },
];

export interface V2SetLike extends LibrarySetLike {
  hasVideo?: boolean;
  coverImage?: string;
  kind?: 'ets' | 'video' | 'podcast' | 'other';
  durationS?: number | null;
  noteCount?: number;
  notesCount?: number;
  modeProgress?: Partial<Record<SkillKey, { rate: number; done: number; best: number | null }>>;
  lastMode?: string | null;
  needsReview?: boolean;
  weakCount?: number;
  orderIndex?: number;
}

export const kindOf = (set: V2SetLike): 'ets' | 'video' | 'podcast' | 'other' => {
  if (set.kind === 'ets' || set.kind === 'video' || set.kind === 'podcast' || set.kind === 'other') return set.kind;
  if (set.hasVideo) return 'video';
  if (set.id.startsWith('studio-')) return 'podcast';
  if (/^set-.*-t\d+-p\d+/.test(set.id)) return 'ets';
  return 'other';
};

/** 1-4 for ETS lessons. `part` may be "Part 3", 3 or missing (derived from the `-pN` suffix of the id). */
export const partNumberOf = (set: V2SetLike): number | null => {
  const raw = set.part as unknown;
  if (typeof raw === 'number' && raw >= 1 && raw <= 4) return raw;
  if (typeof raw === 'string') {
    const m = /([1-4])/.exec(raw);
    if (m && (/^part/i.test(raw.trim()) || /^[1-4]$/.test(raw.trim()))) return Number(m[1]);
  }
  const m = /-p([1-4])(?:\D|$)/.exec(set.id);
  return m ? Number(m[1]) : null;
};

export const noteCountOf = (set: V2SetLike): number => set.noteCount ?? set.notesCount ?? 0;

const clampRate = (n: unknown): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  // Server rate is 0..1; legacy rates are 0..100.
  return Math.max(0, Math.min(100, v));
};

/** Percent 0-100 per skill, in SKILL_KEYS order. Falls back to shadowingRate/completionRate when modeProgress is absent. */
export const segmentRates = (set: V2SetLike): number[] => {
  const mp = set.modeProgress;
  if (mp && typeof mp === 'object') {
    return SKILL_KEYS.map((k) => {
      const r = mp[k]?.rate;
      return typeof r === 'number' && Number.isFinite(r) ? Math.round(Math.max(0, Math.min(1, r)) * 100) : 0;
    });
  }
  return [shadowRate(set), dictationRate(set), 0, 0, 0].map((n) => Math.round(clampRate(n)));
};

export const rateFor = (set: V2SetLike, skill: SkillKey | null): number => {
  const seg = segmentRates(set);
  if (skill) return seg[SKILL_KEYS.indexOf(skill)];
  return Math.round(seg.reduce((a, b) => a + b, 0) / seg.length);
};

export type CardStatus = 'new' | 'learning' | 'done';
export const statusFor = (set: V2SetLike, skill: SkillKey | null): CardStatus => {
  const v = rateFor(set, skill);
  return v <= 0 ? 'new' : v >= 90 ? 'done' : 'learning';
};

export const isReviewSet = (set: V2SetLike, now?: number): boolean =>
  typeof set.needsReview === 'boolean' ? set.needsReview : needsReview(set, now);

/** "5 câu cần ôn" when the server tells how many, otherwise a plain "Cần ôn". */
export const reviewLabel = (set: V2SetLike): string =>
  (set.weakCount ?? 0) > 0 ? `${set.weakCount} câu cần ôn` : 'Cần ôn';

export const recommendedSkill = (set: V2SetLike): SkillKey => {
  const kind = kindOf(set);
  if (kind === 'podcast') return 'full';
  const part = partNumberOf(set);
  if (kind === 'ets' && part) return PART_INFO[part - 1].rec;
  return 'shadowing';
};

/** Mode the lesson opens in: the chosen skill, else (for lessons already started) the last mode, else the recommendation. */
export const lessonMode = (set: V2SetLike, skill: SkillKey | null): string => {
  if (skill) return skillInfo(skill).mode;
  if (set.lastMode && LESSON_MODES.includes(set.lastMode) && statusFor(set, null) !== 'new') return set.lastMode;
  return skillInfo(recommendedSkill(set)).mode;
};
export const lessonHref = (setId: string, mode: string): string => `/listening/${setId}?mode=${mode}`;

export const formatDuration = (seconds?: number | null): string => {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
};

export const daysAgo = (iso?: string | null, now: number = Date.now()): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86400000));
};

export const agoLabel = (iso?: string | null, now: number = Date.now()): string => {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return 'vừa xong';
  if (min < 60) return `${min} phút trước`;
  if (min < 1440) return `${Math.round(min / 60)} giờ trước`;
  return `${Math.floor(min / 1440)} ngày trước`;
};

export interface ViewFilters {
  query: string;
  source: SourceFilter;
  part: number; // 0 = every part
  level: LibraryLevel;
  status: StatusFilter;
  category: string; // 'all' or a category id
  test: number | null;
  sort: SortKey;
}
export const defaultViewFilters: ViewFilters = {
  query: '', source: 'all', part: 0, level: 'all', status: 'all', category: 'all', test: null, sort: 'suggested',
};

export const countActiveFilters = (f: ViewFilters): number =>
  (f.part ? 1 : 0) + (f.level !== 'all' ? 1 : 0) + (f.status !== 'all' ? 1 : 0) + (f.category !== 'all' ? 1 : 0) + (f.test !== null ? 1 : 0);

export const applyFilters = <T extends V2SetLike>(sets: T[], f: ViewFilters, skill: SkillKey | null, now?: number): T[] => {
  const q = normalizeText(f.query);
  return sets.filter((set) => {
    const kind = kindOf(set);
    if (f.source === 'studio') { if (kind !== 'video' && kind !== 'podcast') return false; }
    else if (f.source !== 'all' && kind !== f.source) return false;
    if (f.part && partNumberOf(set) !== f.part) return false;
    if (f.level !== 'all' && levelOf(set) !== f.level) return false;
    if (f.category !== 'all' && !matchesCategory(set, f.category)) return false;
    if (f.test !== null && testNumberOf(set.id) !== f.test) return false;
    if (f.status === 'review') { if (!isReviewSet(set, now)) return false; }
    else if (f.status !== 'all' && statusFor(set, skill) !== f.status) return false;
    if (q) {
      const part = partNumberOf(set);
      const hay = normalizeText(`${set.title} ${set.description ?? ''} ${set.categoryName ?? ''} ${part ? `part ${part} ${PART_INFO[part - 1].name}` : ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
};

export const sortSets = <T extends V2SetLike>(sets: T[], sort: SortKey, skill: SkillKey | null): T[] => {
  const order = (s: T) => s.orderIndex ?? 0;
  const byOrder = (a: T, b: T) => order(a) - order(b);
  const cmp: Record<SortKey, (a: T, b: T) => number> = {
    suggested: (a, b) => {
      const la = statusFor(a, skill) === 'learning' ? 1 : 0, lb = statusFor(b, skill) === 'learning' ? 1 : 0;
      return lb - la || lastStudiedOf(b) - lastStudiedOf(a) || byOrder(a, b);
    },
    recent: (a, b) => lastStudiedOf(b) - lastStudiedOf(a) || byOrder(a, b),
    difficulty: (a, b) => levelOf(a) - levelOf(b) || byOrder(a, b),
    progress: (a, b) => rateFor(b, skill) - rateFor(a, skill) || byOrder(a, b),
    title: (a, b) => a.title.localeCompare(b.title, 'vi') || byOrder(a, b),
  };
  return [...sets].sort(cmp[sort]);
};

export const sourceCounts = (sets: V2SetLike[]) => ({
  all: sets.length,
  ets: sets.filter((s) => kindOf(s) === 'ets').length,
  video: sets.filter((s) => kindOf(s) === 'video').length,
  podcast: sets.filter((s) => kindOf(s) === 'podcast').length,
  studio: sets.filter((s) => kindOf(s) === 'video' || kindOf(s) === 'podcast').length,
});

export interface BoardColumn { level: 1 | 2 | 3; total: number; avg: number; done: number; items: V2SetLike[] }
export const LEVEL_NOTES: Record<1 | 2 | 3, string> = {
  1: 'Câu ngắn, nói chậm, từ quen thuộc.',
  2: 'Tốc độ tự nhiên, từ vựng công việc.',
  3: 'Nói nhanh, nhiều từ mới, giọng đa dạng.',
};
export const buildBoard = <T extends V2SetLike>(sets: T[], skill: SkillKey | null, perColumn = 5): Array<Omit<BoardColumn, 'items'> & { items: T[] }> =>
  ([1, 2, 3] as const).map((level) => {
    const g = sets.filter((s) => levelOf(s) === level);
    const avg = g.length ? Math.round(g.reduce((a, s) => a + rateFor(s, skill), 0) / g.length) : 0;
    return { level, total: g.length, avg, done: g.filter((s) => statusFor(s, skill) === 'done').length, items: g.slice(0, perColumn) };
  });

export interface PartStat { n: number; name: string; desc: string; total: number; started: number; avg: number; level: 1 | 2 | 3 }
export const buildPartStats = (sets: V2SetLike[]): PartStat[] =>
  PART_INFO.map((p) => {
    const g = sets.filter((s) => kindOf(s) === 'ets' && partNumberOf(s) === p.n);
    const avg = g.length ? Math.round(g.reduce((a, s) => a + rateFor(s, null), 0) / g.length) : 0;
    const lv = g.length ? Math.round(g.reduce((a, s) => a + levelOf(s), 0) / g.length) : 2;
    return { n: p.n, name: p.name, desc: p.desc, total: g.length, started: g.filter((s) => rateFor(s, null) > 0).length, avg, level: Math.max(1, Math.min(3, lv)) as 1 | 2 | 3 };
  });

export const reviewRail = <T extends V2SetLike>(sets: T[], limit = 8, now?: number): T[] =>
  sets.filter((s) => isReviewSet(s, now)).sort((a, b) => (lastStudiedOf(a) || 0) - (lastStudiedOf(b) || 0)).slice(0, limit);

export const mediaRail = <T extends V2SetLike>(sets: T[], limit = 10): T[] =>
  sortSets(sets.filter((s) => ['video', 'podcast'].includes(kindOf(s))), 'suggested', null).slice(0, limit);

/** Goal ring fill 0..1. */
export const goalFraction = (done: number, goal: number): number => (goal > 0 ? Math.max(0, Math.min(1, done / goal)) : 0);

/** Short weekday labels for the 7 `week` days (T2..T7, CN). */
export const weekdayLabel = (isoDate: string): string => {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  const w = d.getDay();
  return w === 0 ? 'CN' : `T${w + 1}`;
};

export const SKILL_STORAGE_KEY = 'listening_library_skill';
export const readStoredSkill = (): SkillKey | null => {
  try { const v = localStorage.getItem(SKILL_STORAGE_KEY); return isSkillKey(v) ? v : null; } catch { return null; }
};
export const storeSkill = (skill: SkillKey | null): void => {
  try { if (skill) localStorage.setItem(SKILL_STORAGE_KEY, skill); else localStorage.removeItem(SKILL_STORAGE_KEY); } catch { /* storage blocked */ }
};

export const MODE_LABELS: Record<string, string> = {
  shadowing: 'Shadowing', dictation: 'Nghe chép', watch: 'Chỉ xem', mean_select: 'Chọn nghĩa', word_select: 'Chọn từ',
  listen_check: 'Đúng hay sai', transcribe: 'Chép cả câu', listen_full: 'Nghe cả bài',
};

export interface ResumeView {
  setId: string; title: string; mode: string; sentenceNumber: number; total: number;
  hasVideo: boolean; coverImage: string | null; lastStudiedAt: string | null;
}

interface SummaryResumeLike {
  setId: string; title: string; mode: string; sentenceIndex: number; total: number; hasVideo: boolean;
  coverImage: string | null; lastStudiedAt?: string | null;
}

/** Resume card data: from /listening/summary when present, otherwise the most recently studied unfinished set. */
export const buildResume = (resume: SummaryResumeLike | null | undefined, sets: V2SetLike[]): ResumeView | null => {
  if (resume && resume.setId) {
    const total = Math.max(1, resume.total || 1);
    return {
      setId: resume.setId, title: resume.title, mode: LESSON_MODES.includes(resume.mode) ? resume.mode : 'shadowing',
      sentenceNumber: Math.min(total, Math.max(0, resume.sentenceIndex || 0) + 1), total,
      hasVideo: Boolean(resume.hasVideo), coverImage: resume.coverImage || null, lastStudiedAt: resume.lastStudiedAt ?? null,
    };
  }
  const first = continueSets(sets, 1)[0];
  if (!first) return null;
  const info = continueInfo(first);
  return {
    setId: first.id, title: first.title, mode: info.mode, sentenceNumber: info.sentenceNumber, total: Math.max(1, first.sentenceCount),
    hasVideo: Boolean(first.hasVideo), coverImage: first.coverImage || null,
    lastStudiedAt: first.shadowingLastStudiedAt || first.lastStudiedAt || null,
  };
};

/** First lesson to suggest to a brand-new learner: an easy Part 2, else the easiest lesson. */
export const starterSet = <T extends V2SetLike>(sets: T[]): T | null =>
  sets.find((s) => kindOf(s) === 'ets' && partNumberOf(s) === 2 && levelOf(s) === 1)
  ?? sortSets(sets, 'difficulty', null)[0] ?? null;

export const SAVED_STORAGE_KEY = 'listening_library_saved';
export const readSaved = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(SAVED_STORAGE_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
};
export const writeSaved = (ids: string[]): void => {
  try { localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(ids)); } catch { /* storage blocked */ }
};
