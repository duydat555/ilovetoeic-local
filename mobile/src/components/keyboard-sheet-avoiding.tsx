import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  View,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";

/** How far the keyboard covers the bottom of a box: box bottom (window y) minus keyboard top. */
export function keyboardOverlap(
  boxTop: number,
  boxHeight: number,
  keyboardTop: number,
) {
  return Math.max(0, Math.round(boxTop + boxHeight - keyboardTop));
}

/**
 * Keeps the bottom of a screen above the keyboard, also inside a sheet that does not start at the
 * top of the window. React Native's own KeyboardAvoidingView compares the keyboard (window
 * coordinates) with its position inside its parent, so in a half-height sheet it under-corrects by
 * the sheet's offset and the input stays hidden. This measures the real window position instead.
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
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const [pad] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const sub = Keyboard.addListener(
      "keyboardWillChangeFrame",
      (e: KeyboardEvent) => {
        box.current?.measureInWindow((_x, y, _w, h) => {
          Animated.timing(pad, {
            toValue: keyboardOverlap(y, h, e.endCoordinates.screenY),
            duration: e.duration || 250,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }).start();
        });
      },
    );
    return () => sub.remove();
  }, [pad]);
  if (Platform.OS !== "ios")
    return (
      <KeyboardAvoidingView style={style} behavior="height">
        {children}
      </KeyboardAvoidingView>
    );
  return (
    <View
      ref={box}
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
