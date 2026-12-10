/**
 * Pure logic of the listening lesson modes, shared by web and mobile (no React, no DOM, no React Native).
 * Ported from `client/src/components/listening/modes/modeLogic.ts`, the scoring rules of the web mode
 * components and `client/src/components/listening/shadowing/lessonModes.ts`. Keep the rules identical to web.
 */

/* ---------------- lesson modes ---------------- */

export type LessonMode =
  | 'shadowing' | 'dictation' | 'watch'
  | 'mean_select' | 'word_select' | 'listen_check' | 'transcribe' | 'listen_full';

/** Server mode that stores the progress of a lesson mode (Chỉ xem has no progress of its own). */
export type ProgressMode = Exclude<LessonMode, 'watch'>;

export interface LessonModeDef {
  id: LessonMode;
  label: string;
  progressMode: ProgressMode;
  /** Moving between sentences saves the position for this mode. */
  savesPosition: boolean;
  /** Plays from sentence to sentence with the text visible (no exercise). */
  continuous?: boolean;
}

export const LESSON_MODES: Record<LessonMode, LessonModeDef> = {
  shadowing: { id: 'shadowing', label: 'Shadowing', progressMode: 'shadowing', savesPosition: true },
  dictation: { id: 'dictation', label: 'Nghe chép', progressMode: 'dictation', savesPosition: true },
  // Chỉ xem has no progress: it follows the position of Nghe chép and never overwrites it.
  watch: { id: 'watch', label: 'Chỉ xem', progressMode: 'dictation', savesPosition: false, continuous: true },
  mean_select: { id: 'mean_select', label: 'Chọn nghĩa', progressMode: 'mean_select', savesPosition: true },
  word_select: { id: 'word_select', label: 'Chọn từ', progressMode: 'word_select', savesPosition: true },
  listen_check: { id: 'listen_check', label: 'Nghe check', progressMode: 'listen_check', savesPosition: true },
  transcribe: { id: 'transcribe', label: 'Chép cả câu', progressMode: 'transcribe', savesPosition: true },
  listen_full: { id: 'listen_full', label: 'Nghe cả bài', progressMode: 'listen_full', savesPosition: true, continuous: true },
};

export const LESSON_MODE_ORDER: LessonMode[] = [
  'shadowing', 'dictation', 'watch', 'mean_select', 'word_select', 'listen_check', 'transcribe', 'listen_full',
];
export const DEFAULT_LESSON_MODE: LessonMode = 'dictation';

const MODE_ALIASES: Record<string, LessonMode> = {
  shadow: 'shadowing', dict: 'dictation',
  choose: 'mean_select', 'choose-meaning': 'mean_select', meaning: 'mean_select',
  'choose-word': 'word_select', word: 'word_select',
  check: 'listen_check', copy: 'transcribe', full: 'listen_full',
};

/** `?mode=` value to a lesson mode (unknown or missing values open Nghe chép). */
export const parseLessonMode = (param: string | null | undefined): LessonMode => {
  const raw = (param || '').trim();
  if (raw in LESSON_MODES) return raw as LessonMode;
  return MODE_ALIASES[raw] ?? DEFAULT_LESSON_MODE;
};

/**
 * Sentence to open: an explicit `?sentence=<n>` (0-based) wins, then the saved position of the mode, else the first.
 * Always inside 0..total-1.
 */
export const resolveStartIndex = (
  total: number,
  urlSentence: string | null | undefined,
  savedIndex: number | null | undefined,
): number => {
  const max = Math.max(0, total - 1);
  const clamp = (n: number) => Math.max(0, Math.min(max, Math.floor(n)));
  if (urlSentence !== null && urlSentence !== undefined && /^\d+$/.test(String(urlSentence).trim())) {
    return clamp(Number(urlSentence));
  }
  if (typeof savedIndex === 'number' && Number.isFinite(savedIndex)) return clamp(savedIndex);
  return 0;
};

/** Whether a position save is due: only for modes that own a progress record and only when the index moved. */
export const shouldSavePosition = (mode: LessonMode, index: number, lastSaved: number | null): boolean =>
  LESSON_MODES[mode].savesPosition && index >= 0 && index !== lastSaved;

/* ---------------- progress request bodies (server `ProgressUpdateRequest`, snake_case) ---------------- */

export interface ProgressBody {
  set_id: string;
  mode: string;
  sentence_id?: string;
  sentence_index: number;
  completed: boolean;
  score: number;
  hint_count?: number;
  reset?: boolean;
}

/** Position-only save: no sentence id, `completed:false`, `score:0`, no reset (the server keeps scores). */
export const positionBody = (setId: string, mode: LessonMode, sentenceIndex: number): ProgressBody => ({
  set_id: setId,
  mode: LESSON_MODES[mode].progressMode,
  sentence_index: sentenceIndex,
  completed: false,
  score: 0,
});

export const completeBody = (
  setId: string, mode: LessonMode, sentenceId: string, sentenceIndex: number, score: number, hintCount: number,
): ProgressBody => ({
  set_id: setId,
  mode: LESSON_MODES[mode].progressMode,
  sentence_id: sentenceId,
  sentence_index: sentenceIndex,
  completed: true,
  score,
  hint_count: hintCount,
});

/** "Làm lại câu này": `reset:true` removes the sentence from the completed list. */
export const resetSentenceBody = (
  setId: string, mode: LessonMode, sentenceId: string, sentenceIndex: number,
): ProgressBody => ({
  set_id: setId,
  mode: LESSON_MODES[mode].progressMode,
  sentence_id: sentenceId,
  sentence_index: sentenceIndex,
  completed: false,
  score: 0,
  hint_count: 0,
  reset: true,
});

/* ---------------- shared text helpers ---------------- */

export const TRANSCRIBE_PASS_RATIO = 0.7;

const cleanText = (str: string) =>
  (str || '')
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Lower case without leading/trailing punctuation (Nghe chép and Nghe check compare words this way). */
export const normalizeWord = (w: string): string =>
  (w || '').toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '').trim();

/* ---------------- Chép cả câu ---------------- */

/** Share of the reference words the learner typed. A reference word counts once; extra words lower the score. */
export const transcribeRatio = (typed: string, reference: string): number => transcribeStats(typed, reference).ratio;

export interface TranscribeStats { ratio: number; matches: number; total: number }

/** Same rule as `transcribeRatio`, with the counts the result card shows ("9/12 từ đúng"). */
export const transcribeStats = (typed: string, reference: string): TranscribeStats => {
  const target = cleanText(reference).split(' ').filter(Boolean);
  const user = cleanText(typed).split(' ').filter(Boolean);
  const remaining = [...target];
  let matches = 0;
  user.forEach((w) => {
    const at = remaining.indexOf(w);
    if (at !== -1) {
      remaining.splice(at, 1);
      matches += 1;
    }
  });
  return { ratio: Math.min(1, matches / Math.max(1, target.length, user.length)), matches, total: target.length };
};

/** Score saved for a passed Chép cả câu (null below the 70% pass mark: nothing is saved). */
export const transcribeScore = (ratio: number): number | null =>
  ratio >= TRANSCRIBE_PASS_RATIO ? Math.max(1, Math.round(ratio * 10)) : null;

export type DiffPart =
  | { kind: 'eq'; word: string }
  | { kind: 'swap'; typed: string; word: string }
  | { kind: 'miss'; word: string }
  | { kind: 'extra'; typed: string };

const wordKey = (w: string) => cleanText(w).replace(/\s/g, '');

/** Word-by-word comparison of what was typed with the reference (LCS), in reading order of the reference. */
export const diffWords = (typed: string, reference: string): DiffPart[] => {
  const a = (typed || '').split(/\s+/).filter((w) => wordKey(w));
  const b = (reference || '').split(/\s+/).filter((w) => wordKey(w));
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = wordKey(a[i]) === wordKey(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffPart[] = [];
  let dels: string[] = [];
  let inss: string[] = [];
  const flush = () => {
    const pair = Math.min(dels.length, inss.length);
    for (let k = 0; k < pair; k += 1) out.push({ kind: 'swap', typed: dels[k], word: inss[k] });
    for (let k = pair; k < inss.length; k += 1) out.push({ kind: 'miss', word: inss[k] });
    for (let k = pair; k < dels.length; k += 1) out.push({ kind: 'extra', typed: dels[k] });
    dels = [];
    inss = [];
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && wordKey(a[i]) === wordKey(b[j])) {
      flush();
      out.push({ kind: 'eq', word: b[j] });
      i += 1;
      j += 1;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      inss.push(b[j]);
      j += 1;
    } else {
      dels.push(a[i]);
      i += 1;
    }
  }
  flush();
  return out;
};

/** Letter hint for Chép cả câu: first letter of each word, one dash for every other letter. */
export const letterHint = (reference: string): string =>
  (reference || '').split(/\s+/).filter(Boolean)
    .map((w) => w.replace(/[A-Za-z0-9]/g, (c, k) => (k === 0 ? c : '_')))
    .join(' ');

/* ---------------- Chọn từ ---------------- */

/** The word to hide in "Chọn từ": the stored blank word, else the longest word, so it is always in the sentence. */
export const pickTargetWord = (text: string, wordsToFill?: string[] | null): string => {
  const given = (wordsToFill || []).find((w) => w && w.trim());
  if (given) return given.trim();
  const words = ((text || '').match(/[A-Za-z0-9'-]+/g) || [])
    .map((w) => w.replace(/^[-']+|[-']+$/g, ''))
    .filter(Boolean);
  return words.sort((a, b) => b.length - a.length)[0] || text;
};

export const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const WORD_GAP = '_______';

export const maskWord = (text: string, word: string): string =>
  text.replace(new RegExp(`\\b${escapeRegExp(word)}\\b`, 'i'), WORD_GAP);

export const COMMON_DISTRACTORS = [
  'schedule', 'contract', 'colleagues', 'procedure', 'maintenance', 'equipment', 'proposal', 'financial', 'conference', 'department',
];

const randomShuffle = <T,>(items: T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** At most 4 choices for "Chọn từ": the hidden word, the other blank words, then common TOEIC words not in the sentence. */
export const buildWordOptions = (
  targetWord: string,
  text: string,
  wordsToFill: string[] = [],
  shuffle: <T>(items: T[]) => T[] = randomShuffle,
): string[] => {
  const list = [targetWord];
  wordsToFill.slice(1).forEach((w) => {
    const v = (w || '').trim();
    if (v && list.length < 4) list.push(v);
  });
  const inSentence = new Set((text || '').toLowerCase().match(/[a-z0-9'-]+/g) || []);
  COMMON_DISTRACTORS.forEach((w) => {
    if (!list.includes(w) && !inSentence.has(w) && list.length < 4) list.push(w);
  });
  const seen = new Set<string>();
  const unique = list.filter((w) => {
    const k = w.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return shuffle(unique);
};

/* ---------------- Chọn nghĩa ---------------- */

/**
 * Choices for "Chọn nghĩa": the learner hears the English sentence and picks the Vietnamese meaning.
 * Wrong choices come from the sentence's own list, then from other sentences of the set.
 */
export const buildMeaningOptions = (
  correct: string,
  distractors: string[] = [],
  poolMeanings: string[] = [],
  shuffle: <T>(items: T[]) => T[] = randomShuffle,
): string[] => {
  const wrong = new Set<string>();
  distractors.forEach((d) => {
    const v = (d || '').trim();
    if (v && v !== correct) wrong.add(v);
  });
  if (wrong.size < 3) {
    const extra = Array.from(
      new Set(poolMeanings.map((v) => (v || '').trim()).filter((v) => v && v !== correct && !wrong.has(v))),
    );
    shuffle(extra).slice(0, 3 - wrong.size).forEach((v) => wrong.add(v));
  }
  return shuffle([correct, ...Array.from(wrong).slice(0, 3)]);
};

/** The right answer of "Chọn nghĩa" is Vietnamese; fall back to the English text when the sentence has no translation. */
export const meaningAnswer = (sentence: { text: string; translationVi?: string | null }): string =>
  (sentence.translationVi || '').trim() || sentence.text;

/* ---------------- Nghe chép (điền từ) ---------------- */

export interface DictationToken {
  /** The token as written (punctuation included). Spaces are their own tokens with `space: true`. */
  original: string;
  space: boolean;
  isTarget: boolean;
  /** Normalised word to type for a blank. */
  clean: string;
  prefix: string;
  suffix: string;
  /** 0-based blank number for targets. */
  blank?: number;
}

/** Splits the sentence into words and blanks. Blanks come from `wordsToFill`, else the first word (always ≥1 blank). */
export const buildDictationTokens = (text: string, wordsToFill?: string[] | null): DictationToken[] => {
  let targets = (wordsToFill || []).map(normalizeWord).filter(Boolean);
  if (targets.length === 0) {
    const first = (text || '').match(/[\w'-]+/);
    if (first) targets = [normalizeWord(first[0])];
  }
  const used = new Set<number>();
  let blank = 0;
  return (text || '').split(/(\s+)/).filter((t) => t !== '').map((tok) => {
    if (/^\s+$/.test(tok)) return { original: tok, space: true, isTarget: false, clean: '', prefix: '', suffix: '' };
    const match = tok.match(/^([^\w]*)([\w'-]+)([^\w]*)$/);
    if (!match) return { original: tok, space: false, isTarget: false, clean: '', prefix: '', suffix: '' };
    const clean = normalizeWord(match[2]);
    const at = targets.findIndex((t, i) => t === clean && !used.has(i));
    if (at === -1) {
      return { original: tok, space: false, isTarget: false, clean, prefix: match[1] || '', suffix: match[3] || '' };
    }
    used.add(at);
    const token: DictationToken = {
      original: tok, space: false, isTarget: true, clean, prefix: match[1] || '', suffix: match[3] || '', blank,
    };
    blank += 1;
    return token;
  });
};

/** Every blank typed right (case and edge punctuation ignored). */
export const dictationAllCorrect = (tokens: DictationToken[], inputs: Record<number, string>): boolean =>
  tokens.every((t) => !t.isTarget || normalizeWord(inputs[t.blank!] || '') === t.clean);

export const dictationCorrectCount = (tokens: DictationToken[], inputs: Record<number, string>): number =>
  tokens.filter((t) => t.isTarget && normalizeWord(inputs[t.blank!] || '') === t.clean).length;

/** Nghe chép score: one point off per hint, never below 1. */
export const dictationScore = (hints: number): number => Math.max(1, 10 - Math.max(0, hints));

/* ---------------- Nghe check ---------------- */

export interface CheckToken { index: number; word: string; clean: string }

/** Words of the sentence (trailing punctuation shown apart) for "Nghe check". */
export const listenCheckTokens = (text: string): { tokens: CheckToken[]; trailing: string } => {
  const raw = (text || '').trim();
  const punct = raw.match(/[.,!?;:]+$/);
  const trailing = punct ? punct[0] : '.';
  const cleaned = punct ? raw.slice(0, -punct[0].length) : raw;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return {
    trailing,
    tokens: words.map((word, index) => ({ index, word, clean: word.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '') })),
  };
};

/** Nghe check score: every opened word costs a point, never below 3. */
export const listenCheckScore = (hints: number): number => Math.max(3, 10 - Math.min(7, Math.max(0, hints)));

/* ---------------- media ---------------- */

/** YouTube video id from a watch / short / embed link, or null. */
export const getYouTubeId = (url?: string | null): string | null => {
  if (!url) return null;
  const match = url.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=|&v=)([^#&?]*).*/);
  return match && match[2].length === 11 ? match[2] : null;
};

export const youTubeWatchUrl = (id: string, startSeconds = 0): string =>
  `https://www.youtube.com/watch?v=${id}&t=${Math.max(0, Math.floor(startSeconds))}s`;

export const youTubeThumbnail = (id: string): string => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** True for a link to a video file (mp4/webm/mov/m4v), not for a web page or YouTube. */
export const isPlayableVideoFile = (url?: string | null): boolean => {
  if (!url) return false;
  try {
    return /\.(mp4|webm|mov|m4v)$/i.test(new URL(url, 'http://local').pathname);
  } catch {
    return false;
  }
};

/** Cover picture: a YouTube link becomes its thumbnail; anything else is returned as stored. */
export const coverImageUrl = (value?: string | null): string => {
  const id = getYouTubeId(value);
  return id ? youTubeThumbnail(id) : value || '';
};

/* ---------------- shadowing errors ---------------- */

/** Learner text for the shadowing relay's error codes (same wording as web `shadowLogic.ts`). */
export const SHADOW_ERRORS: Record<string, string> = {
  auth: 'Phiên đăng nhập đã hết hạn. Bạn đăng nhập lại rồi thử nhé.',
  feature_off: 'Tính năng luyện nói bằng AI chưa được bật cho tài khoản của bạn.',
  bad_text: 'Câu mẫu này chưa chấm được. Bạn thử câu khác nhé.',
  ai_unavailable: 'Máy chấm phát âm đang bận hoặc chưa sẵn sàng. Bạn thử lại sau ít phút nhé.',
  already_active: 'Bạn đang luyện nói ở một nơi khác. Hãy đóng nơi đó rồi thử lại.',
  frame_too_large: 'Âm thanh gửi đi quá lớn. Bạn thử nói lại nhé.',
  audio_too_long: 'Bạn nói hơi lâu rồi (tối đa 30 giây). Hãy nói lại ngắn hơn nhé.',
  timeout: 'Chưa nghe thấy giọng bạn. Bấm micro rồi nói to và rõ hơn nhé.',
};

export const shadowErrorText = (code?: string | null): string =>
  (code && SHADOW_ERRORS[code]) || 'Chưa chấm được lượt nói này. Bạn thử lại nhé.';
