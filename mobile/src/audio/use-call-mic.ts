import { useCallback, useEffect, useRef } from "react";
import { callMic } from "../../modules/toeic-native";
import { fromBase64 } from "./pcm";
import { micBlockedReason } from "./mic-support";
import {
  MIC_DENIED,
  requestMicPermission,
  useNativeMic,
} from "./use-native-mic";

/**
 * Microphone for the live voice call. On iOS it is captured by the same engine that plays the
 * assistant (one session, echo cancellation, automatic gain). The generic recorder keeps the other
 * platforms and builds without the native part. Interface matches `useNativeMic`.
 */
export function useCallMic(onBuffer: (pcm: ArrayBuffer) => void) {
  const fallback = useNativeMic(onBuffer);
  const handler = useRef(onBuffer);
  useEffect(() => {
    handler.current = onBuffer;
  }, [onBuffer]);
  const subscription = useRef<{ remove(): void } | null>(null);
  const stop = useCallback(() => {
    subscription.current?.remove();
    subscription.current = null;
    if (callMic.supported) void callMic.stop()?.catch(() => undefined);
  }, []);
  useEffect(() => stop, [stop]);
  const start = useCallback(async () => {
    const blocked = micBlockedReason();
    if (blocked) throw new Error(blocked);
    if (!(await requestMicPermission())) throw new Error(MIC_DENIED);
    stop();
    subscription.current =
      callMic.onBuffer((text) => handler.current(fromBase64(text))) ?? null;
    try {
      await callMic.start();
    } catch (e) {
      stop();
      throw e;
    }
    return true;
  }, [stop]);
  return callMic.supported ? { start, stop, isStreaming: false } : fallback;
}
