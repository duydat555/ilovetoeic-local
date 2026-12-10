import { useSyncExternalStore } from "react";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { mediaUrl } from "../core/api";

/**
 * Word pronunciation like the web `utils/audioPronunciation.ts`: a recorded
 * dictionary file first (US `audioUrl`/`audio_us`, UK `audioUk`/`audio_uk`),
 * then the device voice (`expo-speech`) when there is no recording or it
 * cannot be played. Rate 0.9 like the web default.
 */
export type Accent = "US" | "UK";
export const PRONUNCIATION_RATE = 0.9;
const LOAD_TIMEOUT_MS = 5000;
const ACCENT_KEY = "toeic_mobile_vocab_accent";

export interface PronunciationSource {
  word: string;
  audioUrl?: string;
  audioUs?: string;
  audioUk?: string;
  audioUkUrl?: string;
}

const playable = (url?: string) => {
  const value = (url || "").trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/")) return mediaUrl(value);
  return undefined;
};

/** The recording for an accent; never falls back to the other accent's file. */
export function recordingFor(source: PronunciationSource, accent: Accent) {
  return accent === "UK"
    ? playable(source.audioUk) || playable(source.audioUkUrl)
    : playable(source.audioUrl) || playable(source.audioUs);
}

let active: { player: AudioPlayer; cleanup: () => void } | null = null;

export function stopPronunciation() {
  active?.cleanup();
  active = null;
  try {
    void Speech.stop();
  } catch {
    // The device voice may be unavailable; nothing to stop.
  }
}

export function speakWord(
  word: string,
  accent: Accent = "US",
  onError?: () => void,
) {
  const text = word.trim();
  if (!text) return;
  try {
    void Speech.stop();
    Speech.speak(text, {
      language: accent === "UK" ? "en-GB" : "en-US",
      rate: PRONUNCIATION_RATE,
      onError: () => onError?.(),
    });
  } catch {
    onError?.();
  }
}

/**
 * Plays the recording when there is one, otherwise (or when it fails to
 * load/play) speaks the word. Returns which path was started.
 */
export function playPronunciation(
  source: PronunciationSource,
  accent: Accent = "US",
  onError?: () => void,
): "recording" | "speech" | "none" {
  const text = (source.word || "").trim();
  stopPronunciation();
  if (!text) return "none";
  const uri = recordingFor(source, accent);
  if (!uri) {
    speakWord(text, accent, onError);
    return "speech";
  }
  let player: AudioPlayer;
  try {
    player = createAudioPlayer({ uri });
  } catch {
    speakWord(text, accent, onError);
    return "speech";
  }
  let settled = false;
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let subscription: { remove: () => void } | undefined;
  const cleanup = () => {
    settled = true;
    if (timer) clearTimeout(timer);
    subscription?.remove();
    try {
      player.remove();
    } catch {
      // Already released.
    }
    if (active?.player === player) active = null;
  };
  const fallback = () => {
    if (settled) return;
    cleanup();
    speakWord(text, accent, onError);
  };
  active = { player, cleanup };
  try {
    subscription = player.addListener("playbackStatusUpdate", (status) => {
      if (settled) return;
      if (status.error) fallback();
      else if (status.didJustFinish) cleanup();
      else if (status.isLoaded) loaded = true;
    });
    timer = setTimeout(() => {
      if (!loaded && !player.playing) fallback();
    }, LOAD_TIMEOUT_MS);
    try {
      player.setPlaybackRate(PRONUNCIATION_RATE);
    } catch {
      // Some players cannot change the rate before loading; normal speed is fine.
    }
    player.play();
  } catch {
    fallback();
  }
  return "recording";
}

// Preferred accent, shared by every pronunciation button and kept on the device.
let accent: Accent = "US";
const listeners = new Set<() => void>();
let loadedAccent = false;
const loadAccent = () => {
  if (loadedAccent) return;
  loadedAccent = true;
  AsyncStorage.getItem(ACCENT_KEY)
    .then((value) => {
      if (value === "UK" || value === "US") {
        accent = value;
        listeners.forEach((l) => l());
      }
    })
    .catch(() => undefined);
};
export function setAccent(next: Accent) {
  accent = next;
  listeners.forEach((l) => l());
  AsyncStorage.setItem(ACCENT_KEY, next).catch(() => undefined);
}
export function useAccent(): [Accent, (next: Accent) => void] {
  loadAccent();
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => accent,
    () => accent,
  );
  return [value, setAccent];
}

export const SPEECH_ERROR = {
  title: "Chưa phát được giọng đọc",
  message: "Hãy kiểm tra âm lượng và giọng tiếng Anh trên thiết bị.",
};
