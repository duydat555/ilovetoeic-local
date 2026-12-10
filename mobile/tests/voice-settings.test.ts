import { beforeEach, describe, expect, it } from "@jest/globals";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DEFAULT_VOICE_SETTINGS,
  clampSpeed,
  loadVoiceSettings,
  normalizeVoiceSettings,
  pronunciationOn,
  saveVoiceSettings,
  toStartSettings,
  voiceSettingsKey,
} from "../src/features/voice-settings";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("voice settings", () => {
  it("clamps speed to 0.7-1.3", () => {
    expect(clampSpeed(5)).toBe(1.3);
    expect(clampSpeed(0.1)).toBe(0.7);
    expect(clampSpeed("fast")).toBe(1);
    expect(clampSpeed(1.04)).toBe(1);
  });

  it("falls back on unknown values, including the removed roleplay mode", () => {
    const s = normalizeVoiceSettings({
      mode: "roleplay",
      persona: "angry",
      correction: "never",
      speed: 9,
      voices: { en: "nobody", vi: "Trúc Ly" },
      captions: "yes",
    });
    expect(s).toEqual({
      ...DEFAULT_VOICE_SETTINGS,
      speed: 1.3,
      voices: { vi: "Trúc Ly" },
    });
    expect(normalizeVoiceSettings(null)).toEqual(DEFAULT_VOICE_SETTINGS);
  });

  it("builds the start frame without conversation id unless given, and keeps captions local", () => {
    const s = normalizeVoiceSettings({ mode: "examiner", captions: false });
    const frame = toStartSettings(s);
    expect(frame).toEqual({
      mode: "examiner",
      persona: "friendly",
      correction: "summary",
      speed: 1,
      voices: {},
    });
    expect(toStartSettings(s, "c1")).toMatchObject({ conversation_id: "c1" });
    expect(
      toStartSettings({ ...s, pronunciation_feedback: false }),
    ).toMatchObject({ pronunciation_feedback: false });
  });

  it("derives the pronunciation default from the mode", () => {
    expect(pronunciationOn(DEFAULT_VOICE_SETTINGS)).toBe(false);
    expect(
      pronunciationOn({ ...DEFAULT_VOICE_SETTINGS, mode: "speaking" }),
    ).toBe(true);
    expect(
      pronunciationOn({
        ...DEFAULT_VOICE_SETTINGS,
        mode: "speaking",
        pronunciation_feedback: false,
      }),
    ).toBe(false);
  });

  it("persists per account and survives corrupt storage", async () => {
    const next = {
      ...DEFAULT_VOICE_SETTINGS,
      persona: "strict" as const,
      speed: 0.8,
    };
    await saveVoiceSettings("u1", next);
    expect(await loadVoiceSettings("u1")).toEqual(next);
    expect(await loadVoiceSettings("u2")).toEqual(DEFAULT_VOICE_SETTINGS);
    await AsyncStorage.setItem(voiceSettingsKey("u3"), "{bad");
    expect(await loadVoiceSettings("u3")).toEqual(DEFAULT_VOICE_SETTINGS);
  });
});
