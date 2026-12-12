import { API_BASE_URL, authFetch, sessionService } from './backend';

export type VoiceMode = 'assistant' | 'speaking' | 'roleplay' | 'examiner';
export type VoicePersona = 'friendly' | 'strict' | 'humorous' | 'colleague' | 'hot_tempered';
export type VoiceCorrection = 'instant' | 'summary';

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
  mode: 'assistant',
  persona: 'friendly',
  correction: 'summary',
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
  summary: { mistakes?: VoiceMistake[]; new_words?: VoiceNewWord[]; tip?: string } | null;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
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
  skill: 'speaking' | 'writing';
  kind: 'read_aloud' | 'respond' | 'opinion' | 'email' | 'essay';
  title: string;
  text: string;
  seconds?: number;
  minutes?: number;
}

export interface PhonemeDetail { expected: string; heard: string | null; ok: boolean }
export interface WordScore { word: string; score: number; tip: string; phonemes: PhonemeDetail[] }
export interface PronunciationResult {
  score: number;
  duration: number;
  heard: string;
  words: WordScore[];
  attempt_id?: string;
}

export interface Correction { original: string; better: string; note?: string }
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

export interface WritingResult { overall: number; words: number; rubric: Rubric; attempt_id: string }

export interface PracticeAttempt {
  id: string;
  kind: 'pronunciation' | 'speaking' | 'writing';
  task: string;
  promptId: string;
  overall: number;
  createdAt: string;
}

export interface PracticeAttemptDetail {
  id: string;
  kind: PracticeAttempt['kind'];
  task: string;
  promptText: string;
  response: string;
  overall: number;
  result: { rubric?: Rubric; pronunciation?: PronunciationResult; words?: WordScore[] } & Record<string, unknown>;
  createdAt: string;
}

const sendAudio = <T,>(path: string, pcm: ArrayBuffer) =>
  authFetch<T>(path, { method: 'POST', body: pcm, headers: { 'Content-Type': 'application/octet-stream' } });

/** Voice goes through the same backend as everything else; only the scheme differs. */
export const getVoiceSocketUrl = () => {
  const base = API_BASE_URL.replace(/^http/, 'ws');
  return `${base}/ai/voice/ws`;
};

export const aiService = {
  getToken: sessionService.getToken,

  async getStatus(): Promise<AiStatus> {
    const res = await authFetch<{ data: AiStatus }>('/ai/status');
    return res.data;
  },

  async listConversations(): Promise<ConversationListItem[]> {
    const res = await authFetch<{ data: ConversationListItem[] }>('/ai/conversations');
    return res.data;
  },

  async getConversation(id: string): Promise<ConversationDetail> {
    const res = await authFetch<{ data: ConversationDetail }>(`/ai/conversations/${encodeURIComponent(id)}`);
    return res.data;
  },

  async explain(questionId: string, selected: string): Promise<AiExplanation> {
    return authFetch<AiExplanation>('/ai/explain', {
      method: 'POST',
      body: JSON.stringify({ question_id: questionId, selected }),
    });
  },

  async translate(text: string, options: { context?: string; target?: 'vi' | 'en' } = {}): Promise<AiTranslation> {
    return authFetch<AiTranslation>('/ai/translate', { method: 'POST', body: JSON.stringify({ text, ...options }) });
  },

  async review(): Promise<AiReview> {
    return authFetch<AiReview>('/ai/review', { method: 'POST' });
  },

  async practicePrompts(): Promise<PracticePrompt[]> {
    return (await authFetch<{ prompts: PracticePrompt[] }>('/ai/practice/prompts')).prompts;
  },

  scorePronunciation(text: string, pcm: ArrayBuffer): Promise<PronunciationResult> {
    return sendAudio(`/ai/practice/pronunciation?text=${encodeURIComponent(text)}`, pcm);
  },

  submitSpeaking(promptId: string, pcm: ArrayBuffer): Promise<SpeakingResult> {
    return sendAudio(`/ai/practice/speaking?prompt_id=${encodeURIComponent(promptId)}`, pcm);
  },

  submitWriting(promptId: string, text: string): Promise<WritingResult> {
    return authFetch<WritingResult>('/ai/practice/writing', { method: 'POST', body: JSON.stringify({ prompt_id: promptId, text }) });
  },

  async practiceAttempts(kind?: PracticeAttempt['kind']): Promise<PracticeAttempt[]> {
    const query = kind ? `?kind=${kind}` : '';
    return (await authFetch<{ attempts: PracticeAttempt[] }>(`/ai/practice/attempts${query}`)).attempts;
  },

  practiceAttempt(id: string): Promise<PracticeAttemptDetail> {
    return authFetch<PracticeAttemptDetail>(`/ai/practice/attempts/${encodeURIComponent(id)}`);
  },

  async deleteConversation(id: string): Promise<void> {
    await authFetch(`/ai/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};

const SETTINGS_KEY = 'toeic_voice_settings';

export const loadVoiceSettings = (): VoiceSettings => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    // kind/ref/plan may linger in settings saved by the removed Speaking Hub: drop them.
    const { kind: _kind, ref: _ref, plan: _plan, conversation_id: _cid, ...parsed } = JSON.parse(raw) as Partial<VoiceSettings> & Record<string, unknown>;
    const speed = typeof parsed.speed === 'number' ? Math.min(1.3, Math.max(0.7, parsed.speed)) : 1;
    return { ...DEFAULT_VOICE_SETTINGS, ...parsed, speed, voices: { ...parsed.voices } };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
};

export const saveVoiceSettings = (settings: VoiceSettings) => {
  try {
    const { conversation_id: _cid, ...persistent } = settings;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(persistent));
  } catch {
    // The settings still apply for this visit.
  }
};
