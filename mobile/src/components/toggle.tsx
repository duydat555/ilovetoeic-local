import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Text, View } from "react-native";
import { PressableScale } from "./motion";
import { colors, fonts } from "../core/theme";

const TRACK_W = 52;
const TRACK_H = 32;
const THUMB = 26;
const GAP = 3;

/** Visual switch only (no touch handling): navy when on, slate when off. */
export function SwitchTrack({ on }: { on: boolean }) {
  const [x] = useState(() => new Animated.Value(on ? 1 : 0));
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => {
        if (alive) setReduce(!!v);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    Animated.timing(x, {
      toValue: on ? 1 : 0,
      duration: reduce ? 0 : 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [on, reduce, x]);
  return (
    <View
      accessible={false}
      style={{
        width: TRACK_W,
        height: TRACK_H,
        borderRadius: TRACK_H / 2,
        backgroundColor: on ? colors.navy : colors.trackOff,
        padding: GAP,
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={{
          width: THUMB,
          height: THUMB,
          borderRadius: THUMB / 2,
          backgroundColor: colors.white,
          shadowColor: "#0B1220",
          shadowOpacity: 0.25,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 1 },
          elevation: 2,
          transform: [
            {
              translateX: x.interpolate({
                inputRange: [0, 1],
                outputRange: [0, TRACK_W - THUMB - GAP * 2],
              }),
            },
          ],
        }}
      />
    </View>
  );
}

/** Whole row is the touch target: label (and optional hint) left, switch right. */
export function ToggleRow({
  label,
  hint,
  value,
  onValueChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <PressableScale
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{
        minHeight: 56,
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
        >
          {label}
        </Text>
        {!!hint && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 12,
              lineHeight: 18,
              color: colors.textSecondary,
            }}
          >
            {hint}
          </Text>
        )}
      </View>
      <SwitchTrack on={value} />
    </PressableScale>
  );
}
