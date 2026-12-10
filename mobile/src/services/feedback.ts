import * as ImagePicker from "expo-image-picker";
import { api as authFetch } from "../core/api";

/** The server keeps at most four images per feedback (`feedback.py`). */
export const MAX_FEEDBACK_IMAGES = 4;
// About 4 MB of JPEG once decoded; larger photos are skipped instead of failing the whole send.
const MAX_IMAGE_CHARS = 5_500_000;

/**
 * Opens the photo library and returns compressed JPEG data URLs (like the web `toDataURL('image/jpeg')`).
 * `skipped` counts photos that were too large even after compression.
 */
export async function pickFeedbackImages(
  remaining: number,
): Promise<{ images: string[]; skipped: number }> {
  if (remaining <= 0) return { images: [], skipped: 0 };
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: remaining > 1,
    selectionLimit: remaining,
    quality: 0.6,
    base64: true,
    exif: false,
  });
  if (result.canceled) return { images: [], skipped: 0 };
  const images: string[] = [];
  let skipped = 0;
  for (const asset of result.assets.slice(0, remaining)) {
    if (!asset.base64 || asset.base64.length > MAX_IMAGE_CHARS) {
      skipped += 1;
      continue;
    }
    // Compressed library picks are re-encoded as JPEG on both platforms.
    const mime = asset.mimeType === "image/png" ? "image/png" : "image/jpeg";
    images.push(`data:${mime};base64,${asset.base64}`);
  }
  return { images, skipped };
}

export type FeedbackType = "feature_request" | "suggestion";
export type FeedbackStatus =
  "pending" | "in_progress" | "resolved" | "rejected";

export interface FeedbackItem {
  id: string;
  userId: string;
  type: FeedbackType;
  title: string;
  description: string;
  images: string[];
  status: FeedbackStatus;
  adminResponse?: string | null;
  respondedAt?: string | null;
  respondedBy?: string | null;
  createdAt: string;
  userName?: string;
  userEmail?: string;
  userAvatar?: string;
}

export interface FeedbackCreateInput {
  type: FeedbackType;
  title: string;
  description: string;
  images?: string[];
}

export const feedbackService = {
  async submitFeedback(input: FeedbackCreateInput): Promise<FeedbackItem> {
    const response = await authFetch<{ data: FeedbackItem }>("/feedback", {
      method: "POST",
      body: JSON.stringify({
        ...input,
        images: (input.images ?? []).slice(0, MAX_FEEDBACK_IMAGES),
      }),
    });
    return response.data;
  },

  async getMyFeedback(): Promise<FeedbackItem[]> {
    const response = await authFetch<{ data: FeedbackItem[] }>(
      "/feedback/my-feedback",
    );
    return response.data;
  },
};
