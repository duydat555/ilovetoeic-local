import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { studyTimeService } from "../services/progress";
import { useSession } from "./session";

/** Mirrors web `ActiveTimeTracker`: 30 s heartbeats, at most 60 s per ping. */
export const HEARTBEAT_INTERVAL_MS = 30000;
const MAX_PING_SECONDS = 60;
const MIN_BACKGROUND_SECONDS = 5;
/** A JS timer cannot be late by more than this while the app is really in use. */
const MAX_GAP_SECONDS = 60;

export type StudyPingSource = "heartbeat" | "app_background";
type Ping = (seconds: number, source: StudyPingSource) => Promise<unknown>;

/**
 * Counts foreground time only (AppState `active`). The server records the
 * seconds; the device never derives XP or streaks from them.
 */
export function startStudyHeartbeat(
  ping: Ping,
  appState: {
    currentState: AppStateStatus | string | null | undefined;
    addEventListener: typeof AppState.addEventListener;
  } = AppState,
) {
  let activeSince: number | null = null;
  let pending = 0;
  let pinging = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const collect = () => {
    if (activeSince === null) return;
    const now = Date.now();
    pending += Math.min(
      Math.max(0, (now - activeSince) / 1000),
      MAX_GAP_SECONDS,
    );
    activeSince = now;
  };
  const send = (source: StudyPingSource) => {
    const seconds = Math.min(Math.floor(pending), MAX_PING_SECONDS);
    if (seconds < 1 || stopped) return;
    pending -= seconds;
    pinging = true;
    ping(seconds, source)
      .catch(() => {
        // Keep the time for the next heartbeat (web restores unsent seconds).
        if (!stopped) pending += seconds;
      })
      .finally(() => {
        pinging = false;
      });
  };
  const tick = () => {
    collect();
    if (!pinging && pending >= HEARTBEAT_INTERVAL_MS / 1000) send("heartbeat");
  };
  const resume = () => {
    if (activeSince !== null) return;
    activeSince = Date.now();
    timer = setInterval(tick, HEARTBEAT_INTERVAL_MS);
  };
  const pause = () => {
    collect();
    activeSince = null;
    if (timer) clearInterval(timer);
    timer = null;
  };

  if (appState.currentState === "active") resume();
  const sub = appState.addEventListener("change", (state) => {
    if (state === "active") resume();
    else {
      pause();
      // `inactive` (Control Centre, app switcher, incoming call) only pauses.
      if (state === "background" && pending >= MIN_BACKGROUND_SECONDS)
        send("app_background");
    }
  });
  return () => {
    pause();
    stopped = true;
    sub.remove();
  };
}

/** Signed-in learners only; guests are never pinged. */
export function useStudyHeartbeat() {
  const { user } = useSession();
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    return startStudyHeartbeat((seconds, source) =>
      studyTimeService.ping(seconds, source),
    );
  }, [userId]);
}

export function StudyHeartbeat() {
  useStudyHeartbeat();
  return null;
}
