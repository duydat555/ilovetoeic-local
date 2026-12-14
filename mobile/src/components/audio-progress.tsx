import React, { useEffect, useState } from "react";
import {
  Animated,
  Easing,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { colors } from "../core/theme";

const STEP = 5;
const TRACK = 6;
const THUMB = 20;

/**
 * Seekable progress bar of an audio player. The fill glides with the playback position, a touch
 * or drag anywhere on the bar jumps there (the thumb follows the finger), and screen readers
 * can adjust it in 5-second steps. `disabled` shows progress only (exam listening plays once).
 */
export function AudioProgress({
  position,
  duration,
  disabled,
  onSeek,
}: {
  /** Seconds played inside the clip. */
  position: number;
  /** Clip length in seconds; 0 while loading. */
  duration: number;
  disabled?: boolean;
  /** Called with seconds inside the clip (0..duration). */
  onSeek: (seconds: number) => void;
}) {
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const [fill] = useState(() => new Animated.Value(0));
  const [grow] = useState(() => new Animated.Value(0));
  const ready = duration > 0 && !disabled;
  const fraction =
    duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
  useEffect(() => {
    if (drag !== null) return;
    if (reduce) {
      fill.setValue(fraction);
      return;
    }
    Animated.timing(fill, {
      toValue: fraction,
      duration: 110,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();
  }, [fill, fraction, drag, reduce]);
  useEffect(() => {
    Animated.timing(grow, {
      toValue: drag !== null ? 1 : 0,
      duration: reduce ? 0 : 140,
      useNativeDriver: true,
    }).start();
  }, [grow, drag, reduce]);
  // The thumb stays inside the bar: the track is inset by half a thumb on each side.
  const usable = Math.max(0, width - THUMB);
  const at = (e: GestureResponderEvent) =>
    usable > 0
      ? Math.min(1, Math.max(0, (e.nativeEvent.locationX - THUMB / 2) / usable))
      : 0;
  const shown = drag ?? fraction;
  const seconds = Math.floor(shown * duration);
  const total = Math.floor(duration);
  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel="Tua bài nghe"
      accessibilityValue={{
        min: 0,
        max: total,
        now: Math.min(total, Math.floor(position)),
        text: `${seconds} trên ${total} giây`,
      }}
      accessibilityState={{ disabled: !ready }}
      accessibilityActions={
        ready ? [{ name: "increment" }, { name: "decrement" }] : []
      }
      onAccessibilityAction={(e: AccessibilityActionEvent) => {
        if (!ready) return;
        const delta = e.nativeEvent.actionName === "increment" ? STEP : -STEP;
        onSeek(Math.min(duration, Math.max(0, position + delta)));
      }}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => ready}
      onMoveShouldSetResponder={() => ready}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => setDrag(at(e))}
      onResponderMove={(e) => setDrag(at(e))}
      onResponderRelease={(e) => {
        const f = at(e);
        setDrag(null);
        fill.setValue(f);
        onSeek(f * duration);
      }}
      onResponderTerminate={() => setDrag(null)}
      style={{ height: 40, justifyContent: "center" }}
    >
      <View
        style={{
          height: TRACK,
          borderRadius: TRACK / 2,
          backgroundColor: "#D5DBE8",
          overflow: "hidden",
          marginHorizontal: THUMB / 2,
        }}
      >
        <Animated.View
          style={{
            height: TRACK,
            backgroundColor: colors.navy,
            transform: [
              {
                translateX: Animated.multiply(
                  Animated.subtract(fill, 1),
                  usable,
                ),
              },
            ],
          }}
        />
      </View>
      {ready && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB / 2,
            backgroundColor: colors.navy,
            borderWidth: 3,
            borderColor: "white",
            boxShadow: "0 1px 4px rgba(27,42,74,0.35)",
            transform: [
              {
                translateX:
                  drag !== null
                    ? drag * usable
                    : Animated.multiply(fill, usable),
              },
              {
                scale: grow.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 1.35],
                }),
              },
            ],
          }}
        />
      )}
    </View>
  );
}
