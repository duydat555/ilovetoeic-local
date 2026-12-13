import { Platform } from "react-native";
import * as Device from "expo-device";

export const SIMULATOR_NO_MIC =
  "Máy ảo iPhone không có micro. Hãy thử tính năng này trên điện thoại thật.";

/**
 * Why the microphone cannot be used on this device, or null when it can.
 * The iOS Simulator reports a 0 Hz input; starting capture there makes AVAudioEngine
 * throw inside `installTap` and kills the whole app, so we never start it.
 */
export function micBlockedReason(): string | null {
  try {
    if (Platform.OS === "ios" && Device.isDevice === false)
      return SIMULATOR_NO_MIC;
  } catch {
    /* Device module unavailable: assume a real phone. */
  }
  return null;
}
