import React from "react";
import { View } from "react-native";
import { router, usePathname } from "expo-router";
import { MessageCircle } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PressableScale } from "./motion";
import { useFeatureFlags } from "../core/features";
import { useSession } from "../core/session";
import { colors } from "../core/theme";

/** Main tab screens sit above the floating native tab bar. */
const TAB_PATHS = new Set([
  "/",
  "/practice",
  "/tests",
  "/vocabulary",
  "/profile",
]);
/** Screens where a floating button would get in the way (or is the chat itself). */
const HIDDEN = [
  "/assistant",
  "/community",
  "/listening-lesson",
  "/word",
  "/voice-conversation",
  "/exam",
  "/practice-runner",
  "/arena-match",
  "/grammar-runner",
  "/flashcards",
  "/vocabulary-quiz",
  "/vocabulary-match",
  "/welcome",
  "/login",
  "/register",
  "/forgot-password",
  "/account-status",
  "/ranking-identity",
];
export const bubbleHidden = (path: string) =>
  HIDDEN.some((p) => path === p || path.startsWith(p + "/"));

/**
 * Floating chat bubble: one tap opens the English assistant as a sheet from
 * anywhere in the app. Only for signed-in learners who have the feature.
 */
export function AssistantBubble() {
  const { user } = useSession();
  const flags = useFeatureFlags();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  if (
    !user ||
    flags.loading ||
    !flags.allowed("ai_voice") ||
    bubbleHidden(path)
  )
    return null;
  const bottom = TAB_PATHS.has(path) ? insets.bottom + 92 : insets.bottom + 20;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", right: 16, bottom, zIndex: 50 }}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Mở trợ lý tiếng Anh"
        accessibilityHint="Hỏi ngữ pháp, chữa câu sai hoặc lập lịch học"
        onPress={() => router.push("/assistant")}
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: colors.yellow,
          alignItems: "center",
          justifyContent: "center",
          shadowColor: "#0B1220",
          shadowOpacity: 0.25,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 6,
        }}
      >
        <MessageCircle color={colors.navy} size={26} />
      </PressableScale>
    </View>
  );
}
