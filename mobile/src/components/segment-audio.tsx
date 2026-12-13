import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Text, View } from "react-native";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Pause, Play, RotateCcw } from "lucide-react-native";
import { PressableScale as Pressable } from "./motion";
import { Copy } from "./ui";
import { Equalizer } from "./listening/karaoke";
import { colors, fonts } from "../core/theme";

export const SPEEDS = [0.5, 0.75, 1, 1.25] as const;
export type SegmentAudioHandle = { play: () => void; pause: () => void };

/**
 * Sentence player of a listening lesson. One player lives for the whole lesson:
 * a new URI is loaded with `player.replace`, a new sentence only seeks.
 * Plays `start`..`end` (seconds) and pauses at `end`.
 */
export const SegmentAudio = forwardRef<
  SegmentAudioHandle,
  {
    uri: string;
    start?: number;
    end?: number | null;
    /** Absolute playback time (seconds) while playing; used for karaoke. */
    onTime?: (time: number, playing: boolean) => void;
  }
>(function SegmentAudio({ uri, start = 0, end, onTime }, ref) {
  const [initialUri] = useState(uri);
  const loadedUri = useRef(uri);
  const player = useAudioPlayer(initialUri, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState<number>(1);
  const from = start > 0 ? start : 0;
  useEffect(() => {
    if (loadedUri.current === uri) return;
    loadedUri.current = uri;
    try {
      player.replace(uri);
    } catch {
      // A failed source shows "Đang chuẩn bị âm thanh…" until the next try.
    }
  }, [player, uri]);
  // A new sentence never keeps playing the previous one.
  useEffect(() => {
    try {
      player.pause();
    } catch {
      // Player not ready yet.
    }
  }, [player, uri, from, end]);
  useEffect(() => {
    if (status.playing && end && status.currentTime >= end) player.pause();
  }, [end, status.currentTime, status.playing, player]);
  useEffect(() => {
    onTime?.(status.currentTime, status.playing);
  }, [onTime, status.currentTime, status.playing]);
  const play = () => {
    if (!status.isLoaded) return;
    try {
      const atEnd = end != null && status.currentTime >= end - 0.05;
      if (atEnd || status.currentTime < from || status.didJustFinish)
        void Promise.resolve(player.seekTo(from)).then(() => player.play());
      else player.play();
    } catch {
      // Ignore: the learner can press again.
    }
  };
  useImperativeHandle(ref, () => ({ play, pause: () => player.pause() }));
  const changeSpeed = (next: number) => {
    setSpeed(next);
    try {
      player.setPlaybackRate(next);
    } catch {
      // Older players keep normal speed.
    }
  };
  const ready = status.isLoaded;
  const shownTotal = end != null ? end - from : status.duration;
  const shownNow = Math.max(0, status.currentTime - from);
  return (
    <View
      style={{
        backgroundColor: colors.canvas,
        borderRadius: 20,
        padding: 14,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? "Tạm dừng" : "Nghe câu này"}
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={() => (status.playing ? player.pause() : play())}
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: colors.navy,
            alignItems: "center",
            justifyContent: "center",
            opacity: ready ? 1 : 0.45,
          }}
        >
          {status.playing ? (
            <Pause color="white" size={22} />
          ) : (
            <Play color="white" size={22} />
          )}
        </Pressable>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Copy>{status.playing ? "Đang phát" : "Nghe câu này"}</Copy>
            <Equalizer playing={status.playing} />
          </View>
          <Copy small muted>
            {ready
              ? `${Math.floor(Math.min(shownNow, Math.max(0, shownTotal)))} / ${Math.floor(Math.max(0, shownTotal))} giây`
              : "Đang chuẩn bị âm thanh…"}
          </Copy>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Nghe lại từ đầu câu"
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={() => {
            try {
              void Promise.resolve(player.seekTo(from)).then(() =>
                player.play(),
              );
            } catch {
              // Ignore.
            }
          }}
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            opacity: ready ? 1 : 0.45,
          }}
        >
          <RotateCcw color={colors.navy} size={22} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {SPEEDS.map((s) => (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityLabel={`Tốc độ ${s} lần`}
            accessibilityState={{ selected: speed === s, disabled: !ready }}
            disabled={!ready}
            onPress={() => changeSpeed(s)}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 14,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: speed === s ? colors.navy : colors.white,
              opacity: ready ? 1 : 0.45,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 13,
                color: speed === s ? colors.white : colors.navy,
              }}
            >
              {s}x
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
});
