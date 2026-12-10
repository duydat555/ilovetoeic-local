import React, { useEffect, useRef, useState } from "react";
import { router, usePathname, type Href } from "expo-router";
import { AnnouncementModal } from "../components/announcement-modal";
import { studentDestination } from "../features/student-routes";
import {
  getUnreadPopup,
  hasSeenAnnouncement,
  markAnnouncementRead,
  markAnnouncementSeen,
  type Announcement,
} from "../services/announcements";
import { useSession } from "./session";

/** Screens where nothing may interrupt the learner (exams, live calls, sign-in flow). */
const QUIET = [
  "/account-status",
  "/exam",
  "/practice-runner",
  "/arena-match",
  "/voice-conversation",
  "/welcome",
  "/login",
];
export const isQuietPath = (path: string) =>
  QUIET.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Account-level prompts shown over any screen: the ranking name that students
 * must complete, and the teacher's popup announcement (once per session).
 */
export function StudentGates() {
  const { user, ready } = useSession();
  const path = usePathname();
  const [pending, setPending] = useState<{
    userId: string;
    data: Announcement;
  } | null>(null);
  const pushedIdentity = useRef(false);
  const fetchedFor = useRef<string | null>(null);

  const userId = user?.id ?? null;
  const needsIdentity =
    ready && user?.role === "student" && user.hasValidRankingName === false;
  const quiet = isQuietPath(path);

  useEffect(() => {
    if (path === "/ranking-identity") pushedIdentity.current = false;
  }, [path]);

  useEffect(() => {
    if (!needsIdentity || quiet || path === "/ranking-identity") return;
    if (pushedIdentity.current) return;
    pushedIdentity.current = true;
    router.push("/ranking-identity" as Href);
  }, [needsIdentity, quiet, path]);

  // A new sign-in is a new session: allow one popup check for that account.
  useEffect(() => {
    if (!userId) fetchedFor.current = null;
  }, [userId]);

  useEffect(() => {
    if (!ready || !userId || needsIdentity || quiet) return;
    if (path === "/ranking-identity" || fetchedFor.current === userId) return;
    fetchedFor.current = userId;
    (async () => {
      try {
        const next = await getUnreadPopup();
        if (!next) return;
        if (await hasSeenAnnouncement(userId, next.id)) return;
        setPending({ userId, data: next });
      } catch {
        /* A failed check must never block learning. */
      }
    })();
  }, [ready, userId, needsIdentity, quiet, path]);

  // An announcement fetched for another account is never shown.
  const announcement = pending?.userId === userId ? pending.data : null;
  const close = (open: boolean) => {
    const current = announcement;
    if (!current || !userId) return;
    setPending(null);
    void markAnnouncementSeen(userId, current.id);
    markAnnouncementRead(current.id).catch(() => undefined);
    if (open) {
      const target = current.actionUrl
        ? studentDestination(current.actionUrl)
        : null;
      if (target) router.push(target as Href);
    }
  };
  const canOpen =
    !!announcement?.actionUrl && !!studentDestination(announcement.actionUrl);

  return (
    <AnnouncementModal
      announcement={
        announcement && !quiet && !needsIdentity ? announcement : null
      }
      onDismiss={() => close(false)}
      onAction={canOpen ? () => close(true) : undefined}
    />
  );
}
