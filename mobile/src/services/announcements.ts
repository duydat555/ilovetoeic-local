import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../core/api";

export type AnnouncementType = "info" | "warning" | "success" | "event";
export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: AnnouncementType;
  actionUrl?: string | null;
  actionLabel?: string | null;
}

export const announcementTypeLabel: Record<AnnouncementType, string> = {
  info: "Thông tin",
  warning: "Chú ý",
  success: "Tin vui",
  event: "Sự kiện",
};

const seenKey = (userId: string) =>
  `ilovetoeic.local.announcements.seen.v1:${userId}`;

/** Latest popup announcement the learner has not read yet (or none). */
export async function getUnreadPopup(): Promise<Announcement | null> {
  const result = await api<{ data: Announcement | null }>(
    "/announcements/unread-popup",
  );
  return result?.data ?? null;
}

export const markAnnouncementRead = (id: string) =>
  api(`/announcements/${encodeURIComponent(id)}/read`, { method: "POST" });

async function readSeen(userId: string): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse(
      (await AsyncStorage.getItem(seenKey(userId))) || "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

export async function hasSeenAnnouncement(userId: string, id: string) {
  return (await readSeen(userId)).includes(id);
}

/** Remembers the id on this device; a storage failure is never fatal. */
export async function markAnnouncementSeen(userId: string, id: string) {
  try {
    const seen = await readSeen(userId);
    if (seen.includes(id)) return;
    await AsyncStorage.setItem(
      seenKey(userId),
      JSON.stringify([...seen, id].slice(-50)),
    );
  } catch {
    /* non-critical: the server also remembers the read */
  }
}
