import React, { useEffect, useState } from "react";
import { Animated, Easing, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useReducedMotion } from "react-native-reanimated";
import { Mic, Square } from "lucide-react-native";
import { PressableScale as Pressable } from "../motion";
import { colors, fonts } from "../../core/theme";

export const scoreTone = (score: number) =>
  score >= 80
    ? { label: "Tốt", color: colors.green, soft: colors.softGreen }
    : score >= 60
      ? { label: "Khá", color: "#B7791F", soft: colors.softYellow }
      : { label: "Cần luyện", color: colors.red, soft: colors.softRed };

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const R = 46;
const CIRC = 2 * Math.PI * R;

/** Score ring: the stroke runs in 1 s and the number counts up in 0.9 s (web `ScoreRing`). */
export function ScoreRing({ score }: { score: number }) {
  const reduce = useReducedMotion();
  const tone = scoreTone(score);
  const [progress] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = progress.addListener(({ value }) =>
      setShown(Math.round(Math.min(score, value * 100))),
    );
    if (reduce) {
      progress.setValue(score / 100);
      return () => progress.removeListener(id);
    }
    progress.setValue(0);
    const run = Animated.timing(progress, {
      toValue: score / 100,
      duration: 1000,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    run.start();
    return () => {
      run.stop();
      progress.removeListener(id);
    };
  }, [score, reduce, progress]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Điểm ${score} trên 100, ${tone.label}`}
      style={{
        width: 104,
        height: 104,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={104} height={104} viewBox="0 0 104 104">
        <Circle
          cx={52}
          cy={52}
          r={R}
          stroke={colors.line}
          strokeWidth={9}
          fill="none"
        />
        <AnimatedCircle
          cx={52}
          cy={52}
          r={R}
          stroke={tone.color}
          strokeWidth={9}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${CIRC} ${CIRC}`}
          strokeDashoffset={progress.interpolate({
            inputRange: [0, 1],
            outputRange: [CIRC, 0],
          })}
          transform="rotate(-90 52 52)"
        />
      </Svg>
      <View style={{ position: "absolute", alignItems: "center" }}>
        <Text
          style={{
            fontFamily: fonts.bold,
            fontSize: 30,
            lineHeight: 34,
            color: colors.navy,
            fontVariant: ["tabular-nums"],
          }}
        >
          {shown}
        </Text>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 12,
            color: colors.muted,
          }}
        >
          / 100
        </Text>
      </View>
    </View>
  );
}

/** Bars that move while the microphone is open. */
export function Wave({ active }: { active: boolean }) {
  const reduce = useReducedMotion();
  const [bars] = useState(() =>
    Array.from({ length: 21 }, () => new Animated.Value(0)),
  );
  useEffect(() => {
    if (!active || reduce) {
      bars.forEach((b) => b.setValue(0));
      return undefined;
    }
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b, {
            toValue: 1,
            duration: 260 + ((i * 53) % 220),
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
          Animated.timing(b, {
            toValue: 0,
            duration: 260 + ((i * 37) % 220),
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, reduce, bars]);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 36 }}
    >
      {bars.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            width: 4,
            borderRadius: 2,
            backgroundColor: colors.red,
            height: b.interpolate({
              inputRange: [0, 1],
              outputRange: [6, 14 + ((i * 7) % 22)],
            }),
          }}
        />
      ))}
    </View>
  );
}

/** Round record button; a ring breathes around it while recording. */
export function MicButton({
  recording,
  busy,
  label,
  onPress,
}: {
  recording: boolean;
  busy: boolean;
  label: string;
  onPress: () => void;
}) {
  const reduce = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!recording || reduce) {
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1300,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [recording, reduce, pulse]);
  return (
    <View
      style={{
        width: 88,
        height: 88,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          width: 76,
          height: 76,
          borderRadius: 38,
          backgroundColor: colors.red,
          opacity: pulse.interpolate({
            inputRange: [0, 1],
            outputRange: [0.35, 0],
          }),
          transform: [
            {
              scale: pulse.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 1.15 + 0.2],
              }),
            },
          ],
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={onPress}
        style={{
          width: 76,
          height: 76,
          borderRadius: 38,
          backgroundColor: recording ? colors.red : colors.navy,
          alignItems: "center",
          justifyContent: "center",
          opacity: busy ? 0.5 : 1,
        }}
      >
        {recording ? (
          <Square color="white" size={28} fill="white" />
        ) : (
          <Mic color="white" size={32} />
        )}
      </Pressable>
    </View>
  );
}
