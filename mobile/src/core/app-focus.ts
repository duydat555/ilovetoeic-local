import { AppState, type AppStateStatus } from "react-native";
import { focusManager, onlineManager } from "@tanstack/react-query";

/**
 * Connects React Query to the app lifecycle (there is no `window` focus on
 * native): returning to the app refetches stale queries, and polling with
 * `refetchInterval` pauses while the app is in the background.
 *
 * There is no network-status module installed, so the app is treated as online;
 * returning to the foreground re-announces "online" so paused work resumes.
 * Returns a cleanup that restores React Query's default listeners.
 */
export function setupAppFocus() {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener("change", (state) =>
      setFocused(state === "active"),
    );
    return () => sub.remove();
  });
  onlineManager.setEventListener((setOnline) => {
    setOnline(true);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setOnline(true);
    });
    return () => sub.remove();
  });
  return () => {
    focusManager.setEventListener(() => undefined);
    onlineManager.setEventListener(() => undefined);
  };
}

/**
 * Calls `onActive` when the app returns from the background (a brief iOS
 * `inactive`, e.g. pulling down Control Centre, does not count).
 */
export function onAppActive(onActive: () => void) {
  let wasBackground = false;
  const sub = AppState.addEventListener("change", (state: AppStateStatus) => {
    if (state === "background") wasBackground = true;
    else if (state === "active" && wasBackground) {
      wasBackground = false;
      onActive();
    }
  });
  return () => sub.remove();
}
