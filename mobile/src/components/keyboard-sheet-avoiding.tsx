import React, { useCallback, useEffect, useRef, useState } from "react";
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
  // Top of the keyboard in window coordinates while it is up, otherwise null.
  const keyboardTop = useRef<number | null>(null);
  const sync = useCallback(
    (duration: number) => {
      box.current?.measureInWindow((_x, y, _w, h) => {
        Animated.timing(pad, {
          toValue:
            keyboardTop.current === null
              ? 0
              : keyboardOverlap(y, h, keyboardTop.current),
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start();
      });
    },
    [pad],
  );
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const change = Keyboard.addListener(
      "keyboardWillChangeFrame",
      (e: KeyboardEvent) => {
        keyboardTop.current = e.endCoordinates.screenY;
        sync(e.duration || 250);
      },
    );
    // A sheet may still be resizing (it grows to its tallest detent) when the keyboard starts to
    // move, so measure again once the keyboard has settled.
    const shown = Keyboard.addListener("keyboardDidShow", () => sync(120));
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTop.current = null;
      sync(0);
    });
    return () => {
      change.remove();
      shown.remove();
      hidden.remove();
    };
  }, [sync]);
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
      // The sheet changing height (detent change) moves the bottom edge: measure again.
      onLayout={() => keyboardTop.current !== null && sync(0)}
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
