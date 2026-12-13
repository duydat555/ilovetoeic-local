import React, { useEffect, useMemo, useState } from "react";
import { Animated, Easing, Text, View, type TextStyle } from "react-native";
import { colors, fonts } from "../../core/theme";
import { useReducedMotion } from "react-native-reanimated";
import {
  activeWordAt,
  resolveWordTimings,
  splitWords,
  type WordTiming,
} from "../../features/karaoke";
import type { ListeningSentence } from "../../../../packages/shared/src/types";

/** Words of a sentence with the time each one is spoken (real marks or an estimate). */
export function useWordTimings(sentence: ListeningSentence) {
  return useMemo(() => {
    const words = splitWords(sentence.text);
    const start = sentence.startTime || 0;
    const end = sentence.endTime ?? start + Math.max(1, words.length * 0.4);
    const timings: WordTiming[] = resolveWordTimings(
      words,
      sentence.words,
      start,
      end,
    );
    return { words, timings };
  }, [sentence]);
}
export const activeWord = (timings: WordTiming[], time: number) =>
  activeWordAt(timings, time);

const FILL = "#FFE59A";

/** One word: a yellow bar sweeps behind it while it is spoken (web: `karaoke-sweep`). */
function KaraokeWord({
  text,
  state,
  ms,
  style,
}: {
  text: string;
  state: "idle" | "active" | "said";
  ms: number;
  style?: TextStyle;
}) {
  const reduce = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (state === "idle") fill.setValue(0);
    else if (state === "said" || reduce) fill.setValue(1);
    else {
      fill.setValue(0);
      const run = Animated.timing(fill, {
        toValue: 1,
        duration: Math.max(80, ms),
        easing: Easing.linear,
        useNativeDriver: false,
      });
      run.start();
      return () => run.stop();
    }
    return undefined;
  }, [state, ms, reduce, fill]);
  return (
    <View style={{ borderRadius: 6, overflow: "hidden" }}>
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: fill.interpolate({
            inputRange: [0, 1],
            outputRange: ["0%", "100%"],
          }),
          backgroundColor: FILL,
        }}
      />
      <Text
        accessibilityState={{ selected: state === "active" }}
        style={[
          {
            // Same weight for every word: a bolder current word would reflow the line.
            fontFamily: fonts.medium,
            color: state === "idle" ? colors.muted : colors.navy,
            paddingHorizontal: 2,
          },
          style,
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

/** Sentence whose words light up in step with the audio. `time` is absolute seconds. */
export function KaraokeText({
  words,
  timings,
  time,
  style,
}: {
  words: string[];
  timings: WordTiming[];
  time: number;
  style?: TextStyle;
}) {
  const current = activeWordAt(timings, time);
  return (
    <View
      accessibilityLabel={words.join(" ")}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: 4,
        rowGap: 2,
      }}
    >
      {words.map((w, i) => (
        <KaraokeWord
          key={i}
          text={w}
          state={i < current ? "said" : i === current ? "active" : "idle"}
          ms={((timings[i]?.end ?? 0) - (timings[i]?.start ?? 0)) * 1000}
          style={style}
        />
      ))}
    </View>
  );
}

/** Five bars that dance while audio plays (web: `sh-eq`). Still under Reduce Motion. */
export function Equalizer({ playing }: { playing: boolean }) {
  const reduce = useReducedMotion();
  const [bars] = useState(() =>
    [0, 1, 2, 3, 4].map(() => new Animated.Value(0)),
  );
  useEffect(() => {
    if (!playing || reduce) {
      bars.forEach((b) => b.setValue(0));
      return undefined;
    }
    const loops = bars.map((b, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b, {
            toValue: 1,
            duration: 380 + i * 60,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
          Animated.timing(b, {
            toValue: 0,
            duration: 380 + i * 60,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
        ]),
      ),
    );
    loops.forEach((l, i) => setTimeout(() => l.start(), i * 90));
    return () => loops.forEach((l) => l.stop());
  }, [playing, reduce, bars]);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 3,
        height: 22,
      }}
    >
      {bars.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            width: 4,
            borderRadius: 2,
            backgroundColor: playing ? colors.navy : colors.trackOff,
            height: b.interpolate({ inputRange: [0, 1], outputRange: [5, 22] }),
          }}
        />
      ))}
    </View>
  );
}

export type KaraokeInfo = {
  words: string[];
  timings: WordTiming[];
  /** Absolute playback time in seconds. */
  time: number;
  playing: boolean;
};
