import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
interface Capabilities {
  liquidGlass: boolean;
  reduceMotion: boolean;
  reduceTransparency: boolean;
  voiceOver: boolean;
}
/**
 * Project-owned native module. iOS (Swift, `ios/`) implements everything;
 * Android (Kotlin, `android/`) implements the PCM player only, so
 * `capabilities`/`answerFeedback` stay iOS-only and fall back below.
 */
const native = requireOptionalNativeModule<{
  enqueuePcm(base64: string): Promise<void>;
  flushPcm(): Promise<void>;
  closePcm(): Promise<void>;
  capabilities(): Promise<Capabilities>;
  answerFeedback(correct: boolean): Promise<void>;
  startMic?(): Promise<void>;
  stopMic?(): Promise<void>;
  addListener?(
    name: "micBuffer",
    listener: (event: { data: string }) => void,
  ): { remove(): void };
}>("ToeicNative");
export const nativeCapabilities = () =>
  (Platform.OS === "ios" ? native?.capabilities() : undefined) ??
  Promise.resolve(null);
export async function answerFeedback(correct: boolean) {
  try {
    if (native && Platform.OS === "ios") await native.answerFeedback(correct);
    else
      await Haptics.notificationAsync(
        correct
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Warning,
      );
  } catch {
    /* A device without haptics still completes the answer. */
  }
}

export const pcmOutput = {
  enqueue: (base64: string) =>
    native?.enqueuePcm(base64) ??
    Promise.reject(new Error("Cần mở bản ứng dụng mới để nghe giọng nói.")),
  flush: () => native?.flushPcm(),
  close: () => native?.closePcm(),
};

/**
 * The call microphone (iOS): captured by the same audio engine that plays the assistant's voice, with
 * echo cancellation and automatic gain, as 16 kHz mono PCM16 in base64 chunks. A build without it
 * (older app, Android) reports `supported: false` and the caller uses the generic recorder instead.
 */
export const callMic = {
  supported:
    Platform.OS === "ios" && !!native?.startMic && !!native?.addListener,
  start: () =>
    native?.startMic?.() ?? Promise.reject(new Error("Không có micro.")),
  stop: () => native?.stopMic?.(),
  onBuffer: (listener: (base64Pcm: string) => void) =>
    native?.addListener?.("micBuffer", (e) => listener(e.data)),
};
