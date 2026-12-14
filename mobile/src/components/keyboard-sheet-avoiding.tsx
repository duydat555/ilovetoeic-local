import React, { useEffect, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  View,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";

/** How much of the bottom of the screen the keyboard covers (its top is in screen coordinates). */
export function keyboardOverlap(screenHeight: number, keyboardTop: number) {
  return Math.max(0, Math.round(screenHeight - keyboardTop));
}

/**
 * Keeps the bottom of a screen above the keyboard, also inside a formSheet. Use it as the root of a
 * screen or of a bottom-attached sheet, so its bottom edge is the bottom of the screen.
 *
 * Why not measure: React Native's own KeyboardAvoidingView and `measureInWindow` both work in the
 * coordinates of the sheet, not of the screen (on the New Architecture `measureInWindow` returns
 * y = 0 for the top of a formSheet that actually starts ~160 pt down). Compared with the keyboard
 * (screen coordinates) that under-corrects by the sheet's offset and the input stays hidden under
 * the keyboard. The covered height is simply screen height minus keyboard top.
 * Android resizes the window, so it keeps the stock behavior there.
 */
export function KeyboardSheetAvoiding({
  children,
  style,
  testID,
}: React.PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  testID?: string;
}>) {
  const [pad] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const move = (toValue: number, duration: number) =>
      Animated.timing(pad, {
        toValue,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    const change = Keyboard.addListener(
      "keyboardWillChangeFrame",
      (e: KeyboardEvent) =>
        move(
          keyboardOverlap(
            Dimensions.get("screen").height,
            e.endCoordinates.screenY,
          ),
          e.duration || 250,
        ),
    );
    const hidden = Keyboard.addListener("keyboardWillHide", (e) =>
      move(0, e?.duration || 250),
    );
    return () => {
      change.remove();
      hidden.remove();
    };
  }, [pad]);
  if (Platform.OS !== "ios")
    return (
      <KeyboardAvoidingView style={style} behavior="height">
        {children}
      </KeyboardAvoidingView>
    );
  return (
    <View
      // Keep this view real: a formSheet that finds a ScrollView among flattened children lays the
      // header out underneath it.
      collapsable={false}
      testID={testID}
      style={style}
    >
      <Animated.View
        testID={testID ? `${testID}-inner` : undefined}
        style={{ flex: 1, paddingBottom: pad }}
      >
        {children}
      </Animated.View>
    </View>
  );
}
