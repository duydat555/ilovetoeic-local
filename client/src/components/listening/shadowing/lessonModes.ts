/**
 * Pure logic of the unified lesson shell (no React, no DOM): mode registry, URL parsing, sentence groups,
 * resume index and keyboard routing. Node-testable: `node --test tests/listening-lesson-v2.test.mjs`.
 */

export type LessonMode =
  | 'shadowing' | 'dictation' | 'watch'
  | 'mean_select' | 'word_select' | 'listen_check' | 'transcribe' | 'listen_full';

/** Server mode that stores the progress of a lesson mode (Chỉ xem has no progress of its own). */
export type ProgressMode = Exclude<LessonMode, 'watch'>;

export type StageKind = 'video' | 'audio';
export type IconName = 'mic' | 'pencil' | 'eye' | 'languages' | 'list-checks' | 'check-circle' | 'keyboard' | 'headphones';

export interface ModeDef {
  id: LessonMode;
  name: string;
  /** Small label next to the name (Nghe chép is the "Điền từ" exercise). */
  sub?: string;
  icon: IconName;
  /** Video stage (video / photo / cover) or the compact audio strip. */
  stage: StageKind;
  /** Multiple-choice style exercise (answer is right or wrong). */
  quiz?: boolean;
  /** Plays on from sentence to sentence. */
  continuous?: boolean;
  group?: string;
  desc?: string;
  /** Progress record read for resume and counts. */
  progressMode: ProgressMode;
  /** Does moving between sentences save the position for this mode? */
  savesPosition: boolean;
}

export const MODES: Record<LessonMode, ModeDef> = {
  shadowing: { id: 'shadowing', name: 'Shadowing', icon: 'mic', stage: 'video', progressMode: 'shadowing', savesPosition: true },
  dictation: { id: 'dictation', name: 'Nghe chép', sub: 'Điền từ', icon: 'pencil', stage: 'video', progressMode: 'dictation', savesPosition: true },
  // Chỉ xem has no progress: it follows the position of Nghe chép and never overwrites it.
  watch: { id: 'watch', name: 'Chỉ xem', icon: 'eye', stage: 'video', continuous: true, progressMode: 'dictation', savesPosition: false },
  mean_select: {
    id: 'mean_select', name: 'Chọn nghĩa', icon: 'languages', stage: 'audio', quiz: true, group: 'Nghe & chọn',
    desc: 'Nghe câu rồi chọn nghĩa tiếng Việt đúng.', progressMode: 'mean_select', savesPosition: true,
  },
  word_select: {
    id: 'word_select', name: 'Chọn từ', icon: 'list-checks', stage: 'audio', quiz: true, group: 'Nghe & chọn',
    desc: 'Nghe câu rồi chọn từ còn thiếu trong chỗ trống.', progressMode: 'word_select', savesPosition: true,
  },
  listen_check: {
    id: 'listen_check', name: 'Nghe check', icon: 'check-circle', stage: 'audio', group: 'Nghe & chọn',
    desc: 'Nghe rồi điền lại từng từ vào ô còn trống.', progressMode: 'listen_check', savesPosition: true,
  },
  transcribe: {
    id: 'transcribe', name: 'Chép cả câu', icon: 'keyboard', stage: 'audio', group: 'Viết',
    desc: 'Nghe và gõ lại cả câu, so sánh từng từ với đáp án.', progressMode: 'transcribe', savesPosition: true,
  },
  listen_full: {
    id: 'listen_full', name: 'Nghe cả bài', icon: 'headphones', stage: 'video', continuous: true, group: 'Nghe liên tục',
    desc: 'Nghe liền mạch toàn bài, chữ chạy theo từng từ.', progressMode: 'listen_full', savesPosition: true,
  },
};

export const PRIMARY_MODES: LessonMode[] = ['shadowing', 'dictation', 'watch'];
export const SECONDARY_GROUPS: { title: string; modes: LessonMode[] }[] = [
  { title: 'Nghe & chọn', modes: ['mean_select', 'word_select', 'listen_check'] },
  { title: 'Viết', modes: ['transcribe'] },
  { title: 'Nghe liên tục', modes: ['listen_full'] },
];
export const DEFAULT_MODE: LessonMode = 'dictation';

const ALIASES: Record<string, LessonMode> = {
  shadow: 'shadowing', dict: 'dictation',
  choose: 'mean_select', 'choose-meaning': 'mean_select', meaning: 'mean_select',
  'choose-word': 'word_select', word: 'word_select',
  check: 'listen_check', copy: 'transcribe', full: 'listen_full',
};

/** `?mode=` value to a lesson mode (unknown or missing values open Nghe chép, as before). */
export const parseMode = (param: string | null | undefined): LessonMode => {
  const raw = (param || '').trim();
  if (raw in MODES) return raw as LessonMode;
  return ALIASES[raw] ?? DEFAULT_MODE;
};

export const isPrimaryMode = (mode: LessonMode): boolean => PRIMARY_MODES.includes(mode);
export const isQuizMode = (mode: LessonMode): boolean => Boolean(MODES[mode].quiz);
/** Modes whose card shows the audio strip instead of the video stage. */
export const usesAudioStrip = (mode: LessonMode): boolean => MODES[mode].stage === 'audio';
/** Modes that keep the sentence text out of the list until it is passed (the others show every line). */
export const hidesAnswers = (mode: LessonMode): boolean => !MODES[mode].continuous;

/* ---------------- progress ---------------- */

export interface ProgressLike { completedSentences?: string[] }

/** Passed sentences per mode, for the `x/N` of the "Luyện thêm" menu. Chỉ xem has none. */
export const modeDoneCount = (progress: Record<string, ProgressLike | undefined> | undefined, mode: LessonMode): number | null => {
  if (mode === 'watch') return null;
  const list = progress?.[MODES[mode].progressMode]?.completedSentences;
  return Array.isArray(list) ? list.length : 0;
};

/**
 * Sentence to open: an explicit `?sentence=<n>` (0-based) wins, then the saved position of the mode, else the first.
 * Always inside 0..total-1.
 */
export const resolveStartIndex = (total: number, urlSentence: string | null | undefined, savedIndex: number | null | undefined): number => {
  const max = Math.max(0, total - 1);
  const clamp = (n: number) => Math.max(0, Math.min(max, Math.floor(n)));
  if (urlSentence !== null && urlSentence !== undefined && /^\d+$/.test(String(urlSentence).trim())) return clamp(Number(urlSentence));
  if (typeof savedIndex === 'number' && Number.isFinite(savedIndex)) return clamp(savedIndex);
  return 0;
};

/** Body of a position-only save (contract §3): no sentence id, no score, never completed. */
export const positionPayload = (setId: string, mode: LessonMode, sentenceIndex: number) => ({
  setId,
  mode: MODES[mode].progressMode,
  sentenceIndex,
  completed: false as const,
  score: 0 as const,
});

/** Whether a position save is due: only for modes that own a progress record and only when the index moved. */
export const shouldSavePosition = (mode: LessonMode, index: number, lastSaved: number | null): boolean =>
  MODES[mode].savesPosition && index >= 0 && index !== lastSaved;

/* ---------------- groups (TOEIC Part 3/4 conversations, Part 1 pictures...) ---------------- */

export interface SentenceGroup { groupIndex: number; startIndex: number; endIndex: number; count: number }

/** Groups in order of appearance; empty when the set has a single group (no headers or filter then). */
export const deriveGroups = (sentences: { groupIndex?: number | null }[]): SentenceGroup[] => {
  const map = new Map<number, SentenceGroup>();
  sentences.forEach((s, i) => {
    const g = s.groupIndex || 1;
    const hit = map.get(g);
    if (hit) { hit.count += 1; hit.endIndex = i; } else map.set(g, { groupIndex: g, startIndex: i, endIndex: i, count: 1 });
  });
  const list = Array.from(map.values());
  return list.length > 1 ? list : [];
};

export const groupLabel = (part: string | undefined, groupIndex: number): string => {
  if (part === 'Part 1') return `Tranh ${groupIndex}`;
  if (part === 'Part 2') return `Câu hỏi ${groupIndex + 6}`;
  if (part === 'Part 3') return `Đoạn hội thoại ${groupIndex}`;
  if (part === 'Part 4') return `Bài nói ${groupIndex}`;
  return `Nhóm ${groupIndex}`;
};

/** Short chip label for the group filter. */
export const groupChip = (part: string | undefined, groupIndex: number): string => {
  if (part === 'Part 1') return `Tranh ${groupIndex}`;
  if (part === 'Part 2') return `Câu ${groupIndex + 6}`;
  if (part === 'Part 3') return `Đoạn ${groupIndex}`;
  if (part === 'Part 4') return `Bài ${groupIndex}`;
  return `Nhóm ${groupIndex}`;
};

/** Sentence indexes to list for a group filter (`null` = all). */
export const visibleIndexes = (sentences: { groupIndex?: number | null }[], group: number | null): number[] => {
  const out: number[] = [];
  sentences.forEach((s, i) => { if (group === null || (s.groupIndex || 1) === group) out.push(i); });
  return out;
};

/* ---------------- list row status ---------------- */

/** Number of blanks Nghe chép asks for in a sentence (at least one). */
export const blankCount = (wordsToFill: string[] | undefined | null): number =>
  Math.max(1, (wordsToFill || []).filter((w) => w && w.trim()).length);

/** Short status for a sentence that is not passed yet (list rows of the exercise modes). */
export const pendingStatus = (mode: LessonMode, sentence: { wordsToFill?: string[] | null }, wrong: boolean): string | null => {
  if (MODES[mode].continuous || mode === 'shadowing') return null;
  if (wrong) return 'Chưa đúng';
  if (mode === 'dictation') {
    const n = blankCount(sentence.wordsToFill);
    return `${n} ô trống`;
  }
  return 'Chưa làm';
};

/* ---------------- keyboard ---------------- */

export type KeyAction =
  | { type: 'toggle-play' } | { type: 'mic' } | { type: 'cycle-rep' } | { type: 'cycle-speed' }
  | { type: 'next' } | { type: 'prev' } | { type: 'answer'; n: number } | { type: 'hint' }
  | { type: 'mask' } | { type: 'loop' };

export interface KeyInput { key: string; ctrl?: boolean; meta?: boolean; alt?: boolean; onControl?: boolean }

/**
 * Which action a key triggers in a mode (or null). Typing in a field is filtered by the caller.
 * Keys that other parts own are left out on purpose: Ctrl+Enter (check), Ctrl+H and Tab (Nghe check), Tab inside blanks.
 */
export const routeKey = (mode: LessonMode, input: KeyInput): KeyAction | null => {
  if (input.ctrl || input.meta || input.alt) return null;
  const k = input.key;
  switch (k) {
    case ' ': return input.onControl ? null : { type: 'toggle-play' };
    case 'ArrowRight': return { type: 'next' };
    case 'ArrowLeft': return { type: 'prev' };
    case 'Enter': return input.onControl || mode === 'watch' || mode === 'listen_full' ? null : { type: 'next' };
    case 'r': case 'R': return mode === 'shadowing' ? { type: 'mic' } : null;
    case 'l': case 'L':
      if (mode === 'watch') return { type: 'cycle-speed' };
      if (mode === 'listen_full') return { type: 'loop' };
      if (mode === 'shadowing' || mode === 'dictation') return { type: 'cycle-rep' };
      return null;
    case 'm': case 'M': return mode === 'listen_full' ? { type: 'mask' } : null;
    case 'h': case 'H': return mode === 'mean_select' || mode === 'word_select' ? { type: 'hint' } : null;
    case '1': case '2': case '3': case '4':
      return mode === 'mean_select' || mode === 'word_select' ? { type: 'answer', n: Number(k) } : null;
    default: return null;
  }
};

/** Shortcut hints shown in the bottom bar. */
export const modeKeys = (mode: LessonMode): [string, string][] => {
  switch (mode) {
    case 'shadowing': return [['Space', 'Nghe / Dừng'], ['R', 'Nói / Dừng nói'], ['L', 'Tự lặp'], ['Enter', 'Câu tiếp'], ['‹ ›', 'Câu trước / sau']];
    case 'dictation': return [['Space', 'Nghe / Dừng'], ['Ctrl Enter', 'Kiểm tra'], ['Tab', 'Ô tiếp theo'], ['L', 'Tự lặp'], ['‹ ›', 'Câu trước / sau']];
    case 'watch': return [['Space', 'Phát / Dừng'], ['‹ ›', 'Câu trước / sau'], ['L', 'Đổi tốc độ']];
    case 'mean_select': case 'word_select': return [['Space', 'Nghe lại'], ['1 - 4', 'Chọn đáp án'], ['H', 'Gợi ý'], ['Enter', 'Câu tiếp']];
    case 'listen_check': return [['Space', 'Nghe lại'], ['Tab', 'Hiện cả câu'], ['Ctrl H', 'Mở từ tiếp'], ['Enter', 'Câu tiếp']];
    case 'transcribe': return [['Space', 'Nghe lại'], ['Ctrl Enter', 'Kiểm tra'], ['Enter', 'Câu tiếp']];
    case 'listen_full': return [['Space', 'Phát / Dừng'], ['M', 'Che chữ'], ['L', 'Lặp câu này'], ['‹ ›', 'Câu trước / sau']];
    default: return [];
  }
};

/* ---------------- back button ---------------- */

/** `navigate(-1)` only when the entry before the lesson is the library; else go to `/listening`. */
export const shouldGoBack = (previousPath: string | null | undefined, historyIndex: number | null | undefined, navType?: string): boolean => {
  if (previousPath !== null && previousPath !== undefined) {
    return previousPath === '/listening' || previousPath.startsWith('/listening?');
  }
  // Without the Navigation API: arrived by an in-app push and there is an entry behind us.
  return navType === 'PUSH' && (historyIndex ?? 0) > 0;
};
