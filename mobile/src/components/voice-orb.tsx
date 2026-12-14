import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";
import type { AgentState } from "../features/voice-reducer";

/**
 * The assistant's presence during a voice talk: a flat disc with two soft rings.
 * Colour and pulse follow who is speaking. No gradients; respects Reduce Motion.
 */
const CORE: Record<AgentState, string> = {
  connecting: "#4F7CE8",
  idle: "#4F7CE8",
  listening: "#5A95F7",
  "user-speaking": "#7DB0FF",
  thinking: "#6A74E0",
  "ai-speaking": "#62A4FB",
  muted: "#586174",
};

/** scale reached at the peak of a pulse and the time one pulse takes (ms); 0 = still. */
const PULSE: Record<AgentState, { peak: number; ms: number }> = {
  connecting: { peak: 1.04, ms: 1400 },
  idle: { peak: 1, ms: 0 },
  listening: { peak: 1.05, ms: 1800 },
  "user-speaking": { peak: 1.14, ms: 650 },
  thinking: { peak: 1.06, ms: 1100 },
  "ai-speaking": { peak: 1.16, ms: 750 },
  muted: { peak: 1, ms: 0 },
};

export function VoiceOrb({
  state,
  size = 220,
  level,
}: {
  state: AgentState;
  size?: number;
  /** Loudness 0..1 of whoever is talking; swells the orb on top of the state pulse. */
  level?: Animated.Value;
}) {
  const [pulse] = useState(() => new Animated.Value(0));
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(!!v))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const { peak, ms } = PULSE[state];
  useEffect(() => {
    pulse.setValue(0);
    if (!ms || reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: ms / 2,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: ms / 2,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, ms, reduce]);
  const scale = (from: number) =>
    Animated.multiply(
      pulse.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1 + (peak - 1) * from],
      }),
      level && !reduce
        ? level.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1 + 0.22 * from],
            extrapolate: "clamp",
          })
        : 1,
    );
  const core = CORE[state];
  const ring = (ratio: number, alpha: number, depth: number) => (
    <Animated.View
      style={{
        position: "absolute",
        width: size * ratio,
        height: size * ratio,
        borderRadius: (size * ratio) / 2,
        backgroundColor: core,
        opacity: alpha,
        transform: [{ scale: scale(depth) }],
      }}
    />
  );
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size * 1.5,
        height: size * 1.5,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {ring(1.5, 0.12, 1.6)}
      {ring(1.25, 0.22, 1.3)}
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: core,
          overflow: "hidden",
          transform: [{ scale: scale(1) }],
        }}
      >
        <View
          style={{
            position: "absolute",
            top: size * 0.08,
            left: size * 0.12,
            width: size * 0.62,
            height: size * 0.62,
            borderRadius: size * 0.31,
            backgroundColor: "white",
            opacity: 0.22,
          }}
        />
        <View
          style={{
            position: "absolute",
            bottom: -size * 0.12,
            right: -size * 0.08,
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: size * 0.35,
            backgroundColor: "white",
            opacity: 0.12,
          }}
        />
      </Animated.View>
    </View>
  );
}
