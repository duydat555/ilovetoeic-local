import React from "react";
import { Text } from "react-native";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { PressableScale as Pressable } from "./motion";
import { colors, fonts } from "../core/theme";

/**
 * Back button for screens that ask before leaving (`usePreventRemove`).
 *
 * The native iOS back button starts a UIKit pop first; when JS then refuses it
 * ("Học tiếp") the navigation bar is left blank: no back button, no title.
 * This button starts the pop from JS instead, so a refused leave changes nothing.
 */
export function GuardedBack({ label = "Quay lại" }: { label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
      onPress={() =>
        router.canGoBack() ? router.back() : router.replace("/(tabs)" as never)
      }
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        paddingRight: 8,
      }}
    >
      <ChevronLeft color={colors.navy} size={22} />
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 16, color: colors.navy }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Header options for a screen that may refuse to close. While the guard is on,
 * the swipe-back gesture is off too (it hits the same UIKit problem).
 */
export const guardedBackOptions = (guard: boolean) => ({
  headerBackVisible: false,
  headerLeft: () => <GuardedBack />,
  gestureEnabled: !guard,
});
