import AsyncStorage from "@react-native-async-storage/async-storage";

/** Student voice settings: no role-play (it needs a scenario picker the app does not have). */
export type VoiceMode = "assistant" | "speaking" | "examiner";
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
  /** Left out = the service decides from the mode (on for English practice only). */
  pronunciation_feedback?: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  mode: "assistant",
  persona: "friendly",
  correction: "summary",
  speed: 1,
  voices: {},
  captions: true,
};

export const SPEED_MIN = 0.7;
export const SPEED_MAX = 1.3;
export const SPEED_STEPS = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3] as const;

export const MODE_OPTIONS: {
  value: VoiceMode;
  label: string;
  hint: string;
}[] = [
  {
    value: "assistant",
    label: "Trợ lý TOEIC",
    hint: "Hỏi đáp tự do, trả lời bằng tiếng Việt hoặc tiếng Anh theo cách bạn nói.",
  },
  {
    value: "speaking",
    label: "Luyện nói tiếng Anh",
    hint: "Trò chuyện hoàn toàn bằng tiếng Anh, có gợi ý khi bạn bí từ.",
  },
  {
    value: "examiner",
    label: "Phỏng vấn thử",
    hint: "Giám khảo hỏi từng câu như bài thi nói, nhận xét ở cuối.",
  },
];

export const PERSONA_OPTIONS: { value: VoicePersona; label: string }[] = [
  { value: "friendly", label: "Thân thiện" },
  { value: "strict", label: "Nghiêm khắc" },
  { value: "humorous", label: "Hài hước" },
  { value: "colleague", label: "Đồng nghiệp" },
  { value: "hot_tempered", label: "Nóng tính" },
];

export const CORRECTION_OPTIONS: { value: VoiceCorrection; label: string }[] = [
  { value: "summary", label: "Nhận xét ở cuối" },
  { value: "instant", label: "Sửa ngay khi nói" },
];

export const EN_VOICES = [
  { value: "", label: "Mặc định (giọng trợ lý)" },
  { value: "Quang Anh", label: "Nam, giọng trợ lý: Quang Anh" },
  { value: "am_michael", label: "Nam, giọng Mỹ" },
  { value: "bm_george", label: "Nam, giọng Anh" },
  { value: "af_heart", label: "Nữ, giọng Mỹ" },
  { value: "bf_emma", label: "Nữ, giọng Anh" },
];
export const VI_VOICES = [
  { value: "", label: "Mặc định (giọng trợ lý)" },
  { value: "Quang Anh", label: "Nam, giọng trợ lý: Quang Anh" },
  { value: "Hải Đăng", label: "Nam, giọng Bắc: Hải Đăng" },
  { value: "Quang Sơn", label: "Nam, giọng Trung: Quang Sơn" },
  { value: "Trúc Ly", label: "Nữ, giọng Bắc: Trúc Ly" },
];

export const clampSpeed = (value: unknown) => {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 1;
  return Math.round(Math.min(SPEED_MAX, Math.max(SPEED_MIN, n)) * 10) / 10;
};

const oneOf = <T extends string>(
  value: unknown,
  options: readonly { value: T }[],
  fallback: T,
): T => options.find((o) => o.value === value)?.value ?? fallback;

const knownVoice = (
  value: unknown,
  options: readonly { value: string }[],
): string | undefined =>
  typeof value === "string" && value && options.some((o) => o.value === value)
    ? value
    : undefined;

/** Reads stored settings defensively; anything unknown falls back to the default (old "roleplay" included). */
export function normalizeVoiceSettings(raw: unknown): VoiceSettings {
  const r =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const voices = (
    r.voices && typeof r.voices === "object" ? r.voices : {}
  ) as Record<string, unknown>;
  const en = knownVoice(voices.en, EN_VOICES);
  const vi = knownVoice(voices.vi, VI_VOICES);
  const out: VoiceSettings = {
    mode: oneOf(r.mode, MODE_OPTIONS, DEFAULT_VOICE_SETTINGS.mode),
    persona: oneOf(r.persona, PERSONA_OPTIONS, DEFAULT_VOICE_SETTINGS.persona),
    correction: oneOf(
      r.correction,
      CORRECTION_OPTIONS,
      DEFAULT_VOICE_SETTINGS.correction,
    ),
    speed: clampSpeed(r.speed),
    voices: { ...(en ? { en } : {}), ...(vi ? { vi } : {}) },
    captions: typeof r.captions === "boolean" ? r.captions : true,
  };
  if (typeof r.pronunciation_feedback === "boolean")
    out.pronunciation_feedback = r.pronunciation_feedback;
  return out;
}

/** Effective pronunciation switch shown in the UI. */
export const pronunciationOn = (s: VoiceSettings) =>
  s.pronunciation_feedback ?? s.mode !== "assistant";

/** First WebSocket frame `settings`. Captions are display-only (like the web) and stay on the device. */
export function toStartSettings(s: VoiceSettings, conversationId?: string) {
  return {
    mode: s.mode,
    persona: s.persona,
    correction: s.correction,
    speed: clampSpeed(s.speed),
    voices: { ...s.voices },
    ...(s.pronunciation_feedback === undefined
      ? {}
      : { pronunciation_feedback: s.pronunciation_feedback }),
    ...(conversationId ? { conversation_id: conversationId } : {}),
  };
}

export const voiceSettingsKey = (userId?: string) =>
  `voice-settings:${userId || "guest"}`;

export async function loadVoiceSettings(
  userId?: string,
): Promise<VoiceSettings> {
  try {
    const raw = await AsyncStorage.getItem(voiceSettingsKey(userId));
    return raw
      ? normalizeVoiceSettings(JSON.parse(raw))
      : DEFAULT_VOICE_SETTINGS;
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export async function saveVoiceSettings(
  userId: string | undefined,
  settings: VoiceSettings,
) {
  try {
    await AsyncStorage.setItem(
      voiceSettingsKey(userId),
      JSON.stringify(settings),
    );
  } catch {
    /* A failed save only means the choice is not remembered next time. */
  }
}
