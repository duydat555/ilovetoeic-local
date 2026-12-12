/**
 * Pure logic of the Shadowing lesson (no React, no DOM): turn state machine, scoring labels,
 * word timing for karaoke, WAV building and friendly error messages.
 * Node-testable: `node --test tests/shadow-logic.test.mjs` (Node 22 strips the types).
 */

export const PASS_SCORE = 70;
export const EXTEND_STEP = 0.3;
export const EXTEND_MAX = 1.2;
export const PCM_RATE = 16000;

export type ShadowPhase = 'idle' | 'connecting' | 'listening' | 'scoring' | 'result' | 'error';
export type ShadowWordState = 'pending' | 'current' | 'ok' | 'bad';

export interface PhonemeInfo {
  expected: string;
  heard: string;
  ok: boolean;
}

export interface ShadowWord {
  i: number;
  word: string;
  state: ShadowWordState;
  score: number | null;
  tip?: string;
  phonemes?: PhonemeInfo[];
}

export interface ServerWord {
  i: number;
  word: string;
  state: string;
  score?: number | null;
  tip?: string;
  phonemes?: PhonemeInfo[];
}

export interface ShadowError {
  code: string;
  message: string;
}

export interface ShadowState {
  phase: ShadowPhase;
  text: string;
  words: ShadowWord[];
  cursor: number;
  score: number | null;
  heard: string;
  duration: number;
  error: ShadowError | null;
  /** Counts the turns started for this sentence (drives the "Lần n" tag). */
  turn: number;
}

export type ShadowAction =
  | { type: 'reset'; text: string }
  | { type: 'start' }
  | { type: 'ready' }
  | { type: 'partial'; cursor: number; heard?: string; words: ServerWord[] }
  | { type: 'stop' }
  | { type: 'final'; score: number; duration?: number; heard?: string; words: ServerWord[] }
  | { type: 'timeout' }
  | { type: 'error'; code: string; message?: string }
  | { type: 'socket_closed' }
  | { type: 'cancel' };

export const splitWords = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);

export const pendingWords = (text: string): ShadowWord[] =>
  splitWords(text).map((word, i) => ({ i, word, state: 'pending', score: null }));

export const initialShadowState = (text = ''): ShadowState => ({
  phase: 'idle',
  text,
  words: pendingWords(text),
  cursor: 0,
  score: null,
  heard: '',
  duration: 0,
  error: null,
  turn: 0,
});

const normState = (state: string): ShadowWordState =>
  state === 'ok' || state === 'bad' || state === 'current' ? state : 'pending';

/** Merge a `partial` word list into the words we already show (server order wins, tips are kept). */
export const applyPartial = (current: ShadowWord[], incoming: ServerWord[]): ShadowWord[] => {
  if (!incoming || incoming.length === 0) return current;
  const byIndex = new Map(current.map((w) => [w.i, w]));
  return incoming.map((w) => {
    const prev = byIndex.get(w.i);
    return {
      i: w.i,
      word: w.word || prev?.word || '',
      state: normState(w.state),
      score: typeof w.score === 'number' ? w.score : null,
      tip: w.tip ?? prev?.tip,
      phonemes: w.phonemes ?? prev?.phonemes,
    };
  });
};

const finalWords = (incoming: ServerWord[]): ShadowWord[] =>
  incoming.map((w) => ({
    i: w.i,
    word: w.word,
    state: w.state === 'ok' ? 'ok' : 'bad',
    score: typeof w.score === 'number' ? w.score : 0,
    tip: w.tip || '',
    phonemes: w.phonemes || [],
  }));

export interface FriendlyError {
  message: string;
  /** True when pressing the mic again can plausibly work. */
  retry: boolean;
}

const ERRORS: Record<string, FriendlyError> = {
  auth: { message: 'Phiên đăng nhập đã hết hạn. Bạn đăng nhập lại rồi thử nhé.', retry: false },
  feature_off: { message: 'Tính năng luyện nói bằng AI chưa được bật cho tài khoản của bạn.', retry: false },
  bad_text: { message: 'Câu mẫu này chưa chấm được. Bạn thử câu khác nhé.', retry: false },
  ai_unavailable: { message: 'Máy chấm phát âm đang bận hoặc chưa sẵn sàng. Bạn thử lại sau ít phút nhé.', retry: true },
  already_active: { message: 'Bạn đang luyện nói ở một cửa sổ khác. Hãy đóng cửa sổ đó rồi thử lại.', retry: true },
  frame_too_large: { message: 'Âm thanh gửi đi quá lớn. Bạn thử nói lại nhé.', retry: true },
  audio_too_long: { message: 'Bạn nói hơi lâu rồi (tối đa 30 giây). Hãy nói lại ngắn hơn nhé.', retry: true },
  timeout: { message: 'Chưa nghe thấy giọng bạn. Bấm micro rồi nói to và rõ hơn nhé.', retry: true },
  mic_denied: { message: 'Bạn cần cho phép dùng micro trong trình duyệt để luyện nói.', retry: true },
  mic_none: { message: 'Không tìm thấy micro trên thiết bị này.', retry: true },
  mic_unsupported: { message: 'Trình duyệt này chưa hỗ trợ ghi âm. Bạn thử Chrome, Edge hoặc Safari mới nhé.', retry: false },
  socket_closed: { message: 'Mất kết nối với máy chấm điểm. Bạn bấm micro để thử lại.', retry: true },
  connect_failed: { message: 'Không kết nối được máy chấm điểm. Bạn kiểm tra mạng rồi thử lại nhé.', retry: true },
};

export const mapServerError = (code: string | undefined, fallback?: string): FriendlyError => {
  const known = code ? ERRORS[code] : undefined;
  if (known) return known;
  return { message: fallback && /[À-ỹ]/.test(fallback) ? fallback : 'Có lỗi khi chấm phát âm. Bạn thử lại nhé.', retry: true };
};

export const shadowReducer = (state: ShadowState, action: ShadowAction): ShadowState => {
  switch (action.type) {
    case 'reset':
      return initialShadowState(action.text);
    case 'start':
      if (state.phase === 'connecting' || state.phase === 'listening' || state.phase === 'scoring') return state;
      return {
        ...state,
        phase: 'connecting',
        words: pendingWords(state.text),
        cursor: 0,
        score: null,
        heard: '',
        duration: 0,
        error: null,
        turn: state.turn + 1,
      };
    case 'ready':
      return state.phase === 'connecting' ? { ...state, phase: 'listening' } : state;
    case 'partial':
      if (state.phase !== 'connecting' && state.phase !== 'listening') return state;
      return {
        ...state,
        phase: 'listening',
        cursor: action.cursor,
        heard: action.heard ?? state.heard,
        words: applyPartial(state.words, action.words),
      };
    case 'stop':
      return state.phase === 'listening' || state.phase === 'connecting' ? { ...state, phase: 'scoring' } : state;
    case 'final':
      if (state.phase === 'idle' || state.phase === 'error') return state;
      return {
        ...state,
        phase: 'result',
        score: Math.max(0, Math.min(100, Math.round(action.score))),
        duration: action.duration ?? 0,
        heard: action.heard ?? state.heard,
        words: action.words?.length ? finalWords(action.words) : state.words,
        cursor: action.words?.length ?? state.cursor,
        error: null,
      };
    case 'timeout':
      if (state.phase === 'result' || state.phase === 'idle') return state;
      return { ...state, phase: 'error', words: pendingWords(state.text), error: { code: 'timeout', message: ERRORS.timeout.message } };
    case 'error':
      return {
        ...state,
        phase: 'error',
        words: state.phase === 'result' ? state.words : pendingWords(state.text),
        error: { code: action.code, message: mapServerError(action.code, action.message).message },
      };
    case 'socket_closed':
      if (state.phase === 'connecting' || state.phase === 'listening' || state.phase === 'scoring') {
        return { ...state, phase: 'error', words: pendingWords(state.text), error: { code: 'socket_closed', message: ERRORS.socket_closed.message } };
      }
      return state;
    case 'cancel':
      return state.phase === 'result' ? state : { ...state, phase: 'idle', words: pendingWords(state.text), cursor: 0, error: null };
    default:
      return state;
  }
};

export type ScoreTone = 'ok' | 'warn' | 'bad';

export interface ScoreLabel {
  label: 'Tốt' | 'Khá' | 'Cần luyện';
  tone: ScoreTone;
  /** Class for the score ring colour. */
  ring: '' | 'khá' | 'kem';
}

export const scoreLabel = (score: number): ScoreLabel => {
  if (score >= 80) return { label: 'Tốt', tone: 'ok', ring: '' };
  if (score >= 60) return { label: 'Khá', tone: 'warn', ring: 'khá' };
  return { label: 'Cần luyện', tone: 'bad', ring: 'kem' };
};

export const isPass = (score: number | null | undefined): boolean =>
  typeof score === 'number' && score >= PASS_SCORE;

/* ---------------- karaoke timing ---------------- */

export interface WordTiming {
  start: number;
  end: number;
}

const letters = (w: string) => Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, '').length);

/** Spread [start, end] over the words in proportion to their length (used when the lesson has no word marks). */
export const estimateWordTimings = (words: string[], start: number, end: number): WordTiming[] => {
  if (words.length === 0) return [];
  const total = Math.max(0.2, end - start);
  const weights = words.map((w) => letters(w) + 1.2);
  const sum = weights.reduce((a, b) => a + b, 0);
  let cursor = start;
  return weights.map((wt) => {
    const d = (wt / sum) * total;
    const t = { start: cursor, end: cursor + d };
    cursor += d;
    return t;
  });
};

/** Real word marks when they line up with the displayed words, otherwise an estimate. */
export const resolveWordTimings = (
  words: string[],
  marks: { start: number; end: number }[] | null | undefined,
  start: number,
  end: number,
): WordTiming[] => {
  if (marks && marks.length === words.length && marks.every((m) => Number.isFinite(m.start) && Number.isFinite(m.end))) {
    return marks.map((m) => ({ start: m.start, end: Math.max(m.end, m.start + 0.05) }));
  }
  return estimateWordTimings(words, start, end);
};

/** Index of the word being spoken at absolute time `t`: the last word that started, -1 before the first. */
export const activeWordAt = (timings: WordTiming[], t: number): number => {
  let idx = -1;
  for (let i = 0; i < timings.length; i++) {
    if (t >= timings[i].start) idx = i;
    else break;
  }
  return idx;
};

/* ---------------- WAV ---------------- */

/** PCM16 mono chunks -> a complete WAV file (44-byte header + data). */
export const buildWav = (chunks: ArrayBuffer[], rate = PCM_RATE): Uint8Array => {
  const dataLen = chunks.reduce((n, c) => n + c.byteLength - (c.byteLength % 2), 0);
  const out = new Uint8Array(44 + dataLen);
  const view = new DataView(out.buffer);
  const tag = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, dataLen, true);
  let offset = 44;
  for (const chunk of chunks) {
    const len = chunk.byteLength - (chunk.byteLength % 2);
    out.set(new Uint8Array(chunk, 0, len), offset);
    offset += len;
  }
  return out;
};

/* ---------------- misc helpers ---------------- */

export const clampExtend = (current: number): number =>
  Math.min(EXTEND_MAX, Math.round((current + EXTEND_STEP) * 10) / 10);

export const countWrong = (words: ShadowWord[]): number => words.filter((w) => w.state === 'bad').length;

/** "Đạt" counter helper: ids that count as passed for the shadowing mode. */
export const passedFromScores = (scores: Record<string, number>): string[] =>
  Object.entries(scores).filter(([, s]) => isPass(s)).map(([id]) => id);

/* ---------------- vocabulary underline ---------------- */

const core = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu, '').replace(/’/g, "'");

/**
 * For each displayed word, the index of the vocabulary item it belongs to (or -1).
 * Phrases match a run of consecutive words; single words also match a simple inflection ("schedules").
 */
export const matchVocabWords = (words: string[], terms: string[]): number[] => {
  const out = words.map(() => -1);
  const cores = words.map(core);
  terms.forEach((term, termIdx) => {
    const parts = term.split(/\s+/).map(core).filter(Boolean);
    if (parts.length === 0) return;
    for (let i = 0; i + parts.length <= cores.length; i++) {
      let ok = true;
      for (let k = 0; k < parts.length; k++) {
        const w = cores[i + k];
        const t = parts[k];
        const same = w === t || (t.length > 3 && (w.startsWith(t.slice(0, -1)) && Math.abs(w.length - t.length) <= 3));
        if (!same) { ok = false; break; }
      }
      if (ok) {
        for (let k = 0; k < parts.length; k++) if (out[i + k] === -1) out[i + k] = termIdx;
        break;
      }
    }
  });
  return out;
};

/** True for a link to a video file (mp4/webm/mov/m4v) that a <video> element can play, not for a web page or YouTube. */
export function isPlayableVideoFile(url?: string | null): boolean {
  if (!url) return false;
  try {
    return /\.(mp4|webm|mov|m4v)$/i.test(new URL(url, 'http://local').pathname);
  } catch {
    return false;
  }
}
