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
