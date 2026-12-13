import { useEffect, useCallback, useRef } from "react";
import { AppState } from "react-native";
import {
  useAudioStream,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import { mono16k } from "./pcm";
import { micBlockedReason } from "./mic-support";

export const MIC_DENIED = "Hãy cho phép dùng micro trong Cài đặt để luyện nói.";

/** Asks for the microphone once; resolves false when the learner says no. */
export async function requestMicPermission() {
  const permission = await requestRecordingPermissionsAsync();
  return permission.granted;
}

// The app launches with recording off (root layout); capture turns it on and puts it back afterwards.
const recordingMode = (allowsRecording: boolean) =>
  setAudioModeAsync({ allowsRecording, playsInSilentMode: true }).catch(
    () => undefined,
  );

export function useNativeMic(onBuffer: (pcm: ArrayBuffer) => void) {
  const alive = useRef(true);
  const { stream, isStreaming } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: "int16",
    onBuffer: (b) => onBuffer(mono16k(b)),
  });
  const recording = useRef(false);
  const stop = useCallback(() => {
    stream.stop();
    if (recording.current) {
      recording.current = false;
      void recordingMode(false);
    }
  }, [stream]);
  useEffect(() => {
    alive.current = true;
    // Only a real background stops the mic: iOS reports "inactive" for the permission prompt,
    // Control Centre and incoming-call banners, which must not end a live recording.
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") stop();
    });
    return () => {
      alive.current = false;
      sub.remove();
      stop();
    };
  }, [stop]);
  const start = useCallback(async () => {
    const blocked = micBlockedReason();
    if (blocked) throw new Error(blocked);
    if (!(await requestMicPermission())) throw new Error(MIC_DENIED);
    if (!alive.current) return false;
    recording.current = true;
    await recordingMode(true);
    if (!alive.current) {
      stop();
      return false;
    }
    try {
      await stream.start();
    } catch (e) {
      stop();
      throw e;
    }
    return true;
  }, [stream, stop]);
  return { start, stop, isStreaming };
}
