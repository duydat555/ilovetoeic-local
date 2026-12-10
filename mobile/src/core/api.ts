import { Platform } from "react-native";
import { createApiClient } from "../../../packages/shared/src/http";

import { isLocalUrl } from "../../../packages/shared/src/local-development";
export { isLocalUrl } from "../../../packages/shared/src/local-development";

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  `http://${Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1"}:8000/api/v1`;
if (!isLocalUrl(API_URL))
  throw new Error("This development app only supports local servers.");
let token = "";
export const getApiToken = () => token;
export const setApiToken = (value: string) => {
  token = value;
};
export const api = createApiClient(
  API_URL,
  () => token,
  async (input, init) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    init?.signal?.addEventListener("abort", abort);
    if (init?.signal?.aborted) controller.abort();
    const timeout = setTimeout(
      abort,
      String(input).includes("/ai/") ||
        String(input).includes("/schedule/adjust")
        ? 180000
        : 15000,
    );
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
      init?.signal?.removeEventListener("abort", abort);
    }
  },
);
const DRIVE_ID = /^[\w-]{10,}$/;
/** Google Drive file id from `...?id=<id>` or `.../d/<id>/...` links. */
export function driveFileId(value: string) {
  const isDrive = /^https?:\/\/(drive|docs)\.google\.com\//i.test(value);
  const relative = !/^[a-z][a-z\d+.-]*:/i.test(value);
  if (!isDrive && !relative) return undefined;
  const id =
    value.match(/[?&]id=([^&#]+)/)?.[1] ??
    (isDrive ? value.match(/\/d\/([^/?#]+)/)?.[1] : undefined);
  return id && DRIVE_ID.test(id) ? id : undefined;
}
/**
 * Playable/displayable address for question media (web `formatAudioUrl` /
 * `formatGDriveDirectLink`): Drive audio goes through the local `/audio` proxy,
 * Drive images use the direct image host, other absolute URLs are kept and
 * relative paths resolve against the local server.
 */
export function mediaUrl(
  value?: string | null,
  kind: "audio" | "image" = "audio",
) {
  const raw = value?.trim();
  if (!raw) return undefined;
  const drive = driveFileId(raw);
  if (drive)
    return kind === "image"
      ? `https://lh3.googleusercontent.com/d/${drive}`
      : `${API_URL.replace(/\/$/, "")}/audio?id=${drive}`;
  try {
    return new URL(raw, API_URL.replace(/\/api\/v1\/?$/, "/")).toString();
  } catch {
    return undefined;
  }
}
export function errorMessage(error: unknown) {
  return error instanceof Error &&
    error.name !== "AbortError" &&
    !/network request failed|fetch failed|could not connect|timed? ?out|network connection/i.test(
      error.message,
    )
    ? error.message
    : "Chưa kết nối được máy học tập. Hãy kiểm tra kết nối rồi thử lại.";
}
