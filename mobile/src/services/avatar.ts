import * as ImagePicker from "expo-image-picker";
import type { User } from "../../../packages/shared/src/types";
import { api } from "../core/api";

/** The server rejects an avatar longer than 5,000,000 characters (`ProfileRequest`). */
export const MAX_AVATAR_CHARS = 4_900_000;

export class AvatarTooLargeError extends Error {
  constructor() {
    super("Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.");
  }
}

/** JPEG data URL from picked base64; throws when the result would exceed the limit. */
export function avatarDataUrl(base64: string, mimeType?: string | null) {
  const mime = mimeType === "image/png" ? "image/png" : "image/jpeg";
  const url = `data:${mime};base64,${base64}`;
  if (url.length > MAX_AVATAR_CHARS) throw new AvatarTooLargeError();
  return url;
}

/**
 * Opens the photo library (no camera) with a square crop and returns a
 * compressed data URL, or null when the learner cancels.
 */
export async function pickAvatar(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.5,
    base64: true,
    exif: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.base64) throw new Error("Không đọc được ảnh. Hãy thử ảnh khác.");
  return avatarDataUrl(asset.base64, asset.mimeType);
}

/**
 * Saves only the avatar: every other profile field is sent back as stored so
 * the PUT never clears the name, family name, target or exam date.
 */
export const saveAvatar = (user: User, avatar: string) =>
  api<{ user: User }>("/auth/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: user.name,
      email: user.email,
      avatar,
      family_middle_name: user.familyMiddleName || "",
      target_score: user.targetScore,
      exam_date: (user.examDate || "").slice(0, 10),
    }),
  });
