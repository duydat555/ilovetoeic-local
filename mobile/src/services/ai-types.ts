export type VoiceMode = "assistant" | "speaking" | "roleplay" | "examiner";
export type VoicePersona =
  "friendly" | "strict" | "humorous" | "colleague" | "hot_tempered";
export type VoiceCorrection = "instant" | "summary";

export interface VoiceSettings {
  mode: VoiceMode;
  persona: VoicePersona;
  correction: VoiceCorrection;
  speed: number;
  voices: { en?: string; vi?: string };
  captions: boolean;
  /** Point out unclear words and teach them. Left out = on for the English-practice modes only. */
  pronunciation_feedback?: boolean;
  scenario?: string;
  /** Assistant voice mode: merge the spoken turns into this saved conversation. */
  conversation_id?: string;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  mode: "assistant",
  persona: "friendly",
  correction: "summary",
  speed: 1,
  voices: {},
  captions: true,
};

export interface AiServerInfo {
  key: string;
  label: string;
  ok: boolean;
  model: string;
  profile: string;
  rttMs: number;
}

export interface AiStatus {
  enabled: boolean;
  available: boolean;
  active: AiServerInfo | null;
  servers: AiServerInfo[];
  voiceEnabled: boolean;
}

export interface VoiceMistake {
  original: string;
  better: string;
  note: string;
}

export interface VoiceNewWord {
  word: string;
  meaning_vi: string;
}

export interface VoiceSummary {
  durationSeconds: number;
  turns: number;
  mistakes: VoiceMistake[];
  newWords: VoiceNewWord[];
  tip: string;
  conversationId: string | null;
}

export interface ConversationListItem {
  id: string;
  mode: VoiceMode;
  persona: VoicePersona;
  server: string;
  durationSeconds: number;
  turns: number;
  createdAt: string;
}

export interface ConversationDetail extends ConversationListItem {
  summary: {
    mistakes?: VoiceMistake[];
    new_words?: VoiceNewWord[];
    tip?: string;
  } | null;
  messages: { role: "user" | "assistant"; content: string }[];
}

export interface AiExplanation {
  explanation: string;
  why_wrong?: string[];
  tip?: string;
  cached: boolean;
}

export interface AiTranslation {
  translation: string;
  note?: string;
  cached: boolean;
}

export interface AiReview {
  summary: string;
  strengths?: string[];
  weaknesses?: string[];
  plan?: string[];
  cached: boolean;
  stats: { active_days: number; window_days: number };
}

export interface PracticePrompt {
  id: string;
  skill: "speaking" | "writing";
  kind: "read_aloud" | "respond" | "opinion" | "email" | "essay";
  title: string;
  text: string;
  seconds?: number;
  minutes?: number;
}

export interface PhonemeDetail {
  expected: string;
  heard: string | null;
  ok: boolean;
}
export interface WordScore {
  word: string;
  score: number;
  tip: string;
  phonemes: PhonemeDetail[];
}
export interface PronunciationResult {
  score: number;
  duration: number;
  heard: string;
  words: WordScore[];
  attempt_id?: string;
}

export interface Correction {
  original: string;
  better: string;
  note?: string;
}
export interface Rubric {
  content: number;
  grammar: number;
  vocabulary: number;
  fluency?: number;
  organization?: number;
  summary: string;
  corrections?: Correction[];
  tip?: string;
  improved?: string;
}

export interface SpeakingResult {
  overall: number;
  transcript: string;
  seconds: number;
  words_per_minute: number;
  completeness?: number;
  pronunciation?: PronunciationResult;
  rubric?: Rubric;
  attempt_id: string;
}

export interface WritingResult {
  overall: number;
  words: number;
  rubric: Rubric;
  attempt_id: string;
}

export interface PracticeAttempt {
  id: string;
  kind: "pronunciation" | "speaking" | "writing";
  task: string;
  promptId: string;
  overall: number;
  createdAt: string;
}

export interface PracticeAttemptDetail {
  id: string;
  kind: PracticeAttempt["kind"];
  task: string;
  promptText: string;
  response: string;
  overall: number;
  result: {
    rubric?: Rubric;
    pronunciation?: PronunciationResult;
    words?: WordScore[];
  } & Record<string, unknown>;
  createdAt: string;
}
