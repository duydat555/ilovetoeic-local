import React, { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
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
/** How far the bubble sits above its resting place on the main tabs (the floating tab bar). */
const LIFT = 72;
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
  const reduce = useReducedMotion();
  const eligible = !!user && !flags.loading && flags.allowed("ai_voice");
  const hidden = bubbleHidden(path);
  const lift = TAB_PATHS.has(path) ? LIFT : 0;
  // One bubble that stays mounted: it glides above/below the tab bar and fades in and out while
  // screens change, instead of jumping the moment the route changes (mid screen transition).
  const [shown] = useState(() => new Animated.Value(hidden ? 0 : 1));
  const [rise] = useState(() => new Animated.Value(-lift));
  useEffect(() => {
    const duration = reduce ? 0 : 240;
    const config = {
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    };
    Animated.parallel([
      Animated.timing(shown, { ...config, toValue: hidden ? 0 : 1 }),
      Animated.timing(rise, { ...config, toValue: -lift }),
    ]).start();
  }, [shown, rise, hidden, lift, reduce]);
  if (!eligible) return null;
  return (
    <Animated.View
      testID="assistant-bubble"
      pointerEvents={hidden ? "none" : "box-none"}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      style={{
        position: "absolute",
        right: 16,
        bottom: insets.bottom + 20,
        zIndex: 50,
        opacity: shown,
        transform: [{ translateY: rise }],
      }}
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
    </Animated.View>
  );
}
