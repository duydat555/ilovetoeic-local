import React, { useEffect, useState } from "react";
import { Animated, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { CircleCheck, CircleX } from "lucide-react-native";
import { PressableScale as Pressable } from "./motion";
import { colors, fonts } from "../core/theme";

/** `picked` = chosen but not graded yet (placement, surveys): selectable again, no right/wrong colours. */
export type OptionState = "idle" | "picked" | "right" | "wrong" | "dim" | "out";
export function OptionButton({
  label,
  prefix,
  state,
  onPress,
  a11yLabel,
}: {
  label: string;
  /** Spoken name when it differs from the text (for example "B. beta"). */
  a11yLabel?: string;
  prefix?: string;
  state: OptionState;
  onPress: () => void;
}) {
  const reduce = useReducedMotion();
  const [shake] = useState(() => new Animated.Value(0));
  // A wrong pick shakes once (web: option shake); still under Reduce Motion.
  useEffect(() => {
    if (state !== "wrong" || reduce) return;
    Animated.sequence([
      Animated.timing(shake, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: -1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 0,
        duration: 60,
        useNativeDriver: true,
      }),
    ]).start();
  }, [state, reduce, shake]);
  const bg =
    state === "right"
      ? colors.softGreen
      : state === "wrong"
        ? colors.softRed
        : state === "picked"
          ? colors.blue
          : colors.canvas;
  const border =
    state === "right"
      ? colors.green
      : state === "wrong"
        ? colors.red
        : state === "picked"
          ? colors.navy
          : "transparent";
  const disabled = state !== "idle" && state !== "picked";
  return (
    <Animated.View
      style={{
        transform: [
          {
            translateX: shake.interpolate({
              inputRange: [-1, 1],
              outputRange: [-8, 8],
            }),
          },
        ],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11yLabel ?? label}
        accessibilityState={{
          disabled,
          selected:
            state === "wrong" || state === "right" || state === "picked",
        }}
        disabled={disabled}
        onPress={onPress}
        style={{
          minHeight: 56,
          borderRadius: 16,
          borderCurve: "continuous",
          borderWidth: 2,
          borderColor: border,
          backgroundColor: bg,
          paddingHorizontal: 12,
          paddingVertical: 10,
          flexDirection: "row",
          gap: 12,
          alignItems: "center",
          opacity: state === "dim" || state === "out" ? 0.5 : 1,
        }}
      >
        {prefix && (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor:
                state === "right"
                  ? colors.green
                  : state === "wrong"
                    ? colors.red
                    : state === "picked"
                      ? colors.navy
                      : colors.white,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 14,
                color:
                  state === "right" || state === "wrong" || state === "picked"
                    ? "white"
                    : colors.navy,
              }}
            >
              {prefix}
            </Text>
          </View>
        )}
        <Text
          style={{
            flex: 1,
            fontFamily: fonts.medium,
            fontSize: 15,
            lineHeight: 22,
            color: colors.navy,
            textDecorationLine: state === "out" ? "line-through" : "none",
          }}
        >
          {label}
        </Text>
        {state === "right" && <CircleCheck color={colors.green} size={22} />}
        {state === "wrong" && <CircleX color={colors.red} size={22} />}
      </Pressable>
    </Animated.View>
  );
}
