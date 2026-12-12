// Pure helpers for the assistant's microphone features. No React, no browser APIs: tested in plain Node.

/** PCM16 mono at 16 kHz: bytes per second. */
export const PCM_BYTES_PER_SECOND = 32000;
export const MAX_DICTATION_SECONDS = 60;
export const MIN_DICTATION_SECONDS = 0.5;
export const MAX_DICTATION_BYTES = MAX_DICTATION_SECONDS * PCM_BYTES_PER_SECOND;
export const MIN_DICTATION_BYTES = Math.round(MIN_DICTATION_SECONDS * PCM_BYTES_PER_SECOND);
export const WAVE_BARS = 72;

export const pcmSeconds = (bytes: number) => bytes / PCM_BYTES_PER_SECOND;

/** 75 -> "1:15" */
export const formatClock = (totalSeconds: number) => {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** 9 -> "9 giây", 75 -> "1 phút 15 giây", 120 -> "2 phút" */
export const formatDuration = (totalSeconds: number) => {
  const s = Math.max(0, Math.round(totalSeconds));
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} phút ${r} giây` : `${m} phút`;
};

/** Joins recorded frames into one buffer, never longer than the server accepts. */
export const joinPcm = (chunks: ArrayBuffer[], maxBytes = MAX_DICTATION_BYTES): ArrayBuffer => {
  const total = Math.min(maxBytes, chunks.reduce((n, c) => n + c.byteLength, 0));
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= total) break;
    const part = new Uint8Array(chunk, 0, Math.min(chunk.byteLength, total - offset));
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out.buffer;
};

/** New text goes after what is already typed, never replacing it. */
export const appendTranscript = (current: string, text: string, maxLength = Infinity) => {
  const add = text.trim();
  if (!add) return current;
  const base = current.replace(/\s+$/, '');
  const joined = base ? `${base} ${add}` : add;
  return joined.slice(0, maxLength);
};

/** Rolls a new loudness sample into the waveform (oldest bar leaves). Height is a 0.12..1 fraction. */
export const pushWave = (bars: number[], level: number, max = WAVE_BARS) => {
  const clamped = Math.min(1, Math.max(0, level));
  const next = [...bars, 0.12 + clamped * 0.88];
  return next.length > max ? next.slice(next.length - max) : next;
};

/** Friendly Vietnamese text for a failed transcription. `detail` is the server's own message, if any. */
export const transcribeErrorMessage = (status: number, detail = '') => {
  if (status === 413) return 'Đoạn ghi âm quá dài, bạn thử nói ngắn hơn (tối đa 1 phút).';
  if (status === 422) return detail || 'Mình chưa nghe rõ, bạn thử nói lại nhé.';
  if (status === 503) return 'Tính năng nhận chữ đang tạm nghỉ, bạn thử lại sau ít phút hoặc gõ trực tiếp nhé.';
  if (status === 403) return 'Tính năng này hiện chưa mở cho tài khoản của bạn.';
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  return detail || 'Chưa nhận chữ được, bạn thử lại nhé.';
};

export interface VoiceCaptionInput {
  agent: string;
  entries: Array<{ role: 'user' | 'assistant'; text: string; interrupted?: boolean }>;
}

export interface VoiceCaption { kind: 'ai' | 'user' | 'none'; text: string }

const MAX_CAPTION_CHARS = 240;

/** The tail of a text, cut at a sentence start so a long reply never overflows the screen. */
export const tailSentences = (text: string, maxChars = MAX_CAPTION_CHARS) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const sentences = clean.match(/[^.!?…]+[.!?…]*\s*/g) ?? [clean];
  let out = '';
  for (let i = sentences.length - 1; i >= 0; i--) {
    if ((sentences[i] + out).length > maxChars && out) break;
    out = sentences[i] + out;
  }
  const result = out.trim();
  return result.length > maxChars ? `…${result.slice(result.length - maxChars)}` : result;
};

/** What to show under the orb: the assistant's current words while it talks, otherwise the learner's last sentence. */
export const pickCaption = ({ agent, entries }: VoiceCaptionInput): VoiceCaption => {
  const lastOf = (role: 'user' | 'assistant') => [...entries].reverse().find((e) => e.role === role);
  const last = entries[entries.length - 1];
  if (!last) return { kind: 'none', text: '' };
  if (agent === 'ai-speaking') {
    const ai = last.role === 'assistant' ? last : lastOf('assistant');
    return ai ? { kind: 'ai', text: tailSentences(ai.text) } : { kind: 'none', text: '' };
  }
  if (agent === 'thinking' || agent === 'user-speaking') {
    const user = lastOf('user');
    return user ? { kind: 'user', text: tailSentences(user.text) } : { kind: 'none', text: '' };
  }
  return last.role === 'assistant'
    ? { kind: 'ai', text: tailSentences(last.text) }
    : { kind: 'user', text: tailSentences(last.text) };
};

export type VoiceStatusKey = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'ending';

export const voiceStatus = (phase: string, agent: string): VoiceStatusKey => {
  if (phase === 'ending') return 'ending';
  if (agent === 'muted') return 'muted';
  if (agent === 'ai-speaking') return 'speaking';
  if (agent === 'thinking') return 'thinking';
  if (agent === 'listening' || agent === 'user-speaking') return 'listening';
  return 'connecting';
};

export const VOICE_STATUS_LABEL: Record<VoiceStatusKey, string> = {
  connecting: 'Đang kết nối…',
  listening: 'Đang nghe bạn nói',
  thinking: 'Đang suy nghĩ',
  speaking: 'Đang trả lời',
  muted: 'Micro đang tắt',
  ending: 'Đang tổng kết cuộc trò chuyện…',
};

export interface VoiceSummaryCardData {
  durationLabel: string;
  turns: number;
  available: boolean;
  keyPoints: Array<{ original: string; better: string; note: string }>;
  words: Array<{ word: string; meaning: string }>;
  tip: string;
  transcript: Array<{ role: 'user' | 'assistant'; text: string }>;
}

interface SummaryInput {
  durationSeconds: number;
  turns: number;
  available: boolean;
  mistakes: Array<{ original: string; better: string; note: string }>;
  newWords: Array<{ word: string; meaning_vi: string }>;
  tip: string;
}

/** Turns the `summary` event (plus the spoken lines) into what the card shows. */
export const buildSummaryCard = (
  summary: SummaryInput,
  entries: Array<{ role: 'user' | 'assistant'; text: string }>,
  clientSeconds = 0,
): VoiceSummaryCardData => {
  const seconds = summary.durationSeconds > 0 ? summary.durationSeconds : clientSeconds;
  const userTurns = entries.filter((e) => e.role === 'user' && e.text.trim()).length;
  return {
    durationLabel: formatDuration(seconds),
    turns: summary.turns > 0 ? summary.turns : userTurns,
    available: summary.available,
    keyPoints: summary.mistakes.filter((m) => m && (m.better || m.original)),
    words: summary.newWords.filter((w) => w && w.word).map((w) => ({ word: w.word, meaning: w.meaning_vi })),
    tip: summary.tip.trim(),
    transcript: entries.filter((e) => e.text.trim()).map((e) => ({ role: e.role, text: e.text })),
  };
};
