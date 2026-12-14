import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { PressableScale as Pressable } from "./motion";
import { Image } from "expo-image";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Pause, Play, RotateCcw } from "lucide-react-native";
import { Copy } from "./ui";
import { GlassControls } from "./glass-controls";
import { AudioProgress } from "./audio-progress";
import { SPEEDS } from "./segment-audio";
import { Equalizer } from "./listening/karaoke";
import { colors, fonts } from "../core/theme";

/** The player object belongs to expo-audio; this sets its level outside React's render rules. */
function fullVolume(p: { volume?: number }) {
  if ("volume" in p) p.volume = 1;
}

const RATE_KEY = "audio_playback_rate";
const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
export function QuestionImage({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <Copy muted>Chưa tải được hình minh họa. Hãy kiểm tra kết nối.</Copy>
  ) : (
    <Image
      source={{ uri }}
      style={{ width: "100%", height: 220, borderRadius: 16 }}
      contentFit="contain"
      onError={() => setFailed(true)}
    />
  );
}
/**
 * Question audio player shared by practice, exams, review and Arena.
 * - `start`/`end` (seconds) play only that segment (Arena, sentence clips).
 * - `autoPlay` starts once loaded; `locked` hides pause/replay (exam
 *   Listening, like the web `examMode locked`); `onEnded` fires once when the
 *   clip finishes or reaches `end`.
 */
export function QuestionAudio({
  uri,
  start,
  end,
  autoPlay = false,
  locked = false,
  onEnded,
}: {
  uri: string;
  start?: number;
  end?: number;
  autoPlay?: boolean;
  locked?: boolean;
  onEnded?: () => void;
}) {
  const player = useAudioPlayer(uri, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const ended = useRef(false);
  const autoStarted = useRef(false);
  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onEndedRef.current = onEnded;
  }, [onEnded]);
  const from = start && start > 0 ? start : 0;
  // Learner's speed (shared by every player, like the web); exam listening always plays at 1x.
  const [speed, setSpeed] = useState<number>(1);
  useEffect(() => {
    if (locked) return;
    let alive = true;
    void AsyncStorage.getItem(RATE_KEY).then((v) => {
      const saved = Number(v);
      if (alive && (SPEEDS as readonly number[]).includes(saved))
        setSpeed(saved);
    });
    return () => {
      alive = false;
    };
  }, [locked]);
  const rate = locked ? 1 : speed;
  useEffect(() => {
    try {
      player.setPlaybackRate?.(rate);
    } catch {
      // The player keeps normal speed.
    }
  }, [player, rate, status.isLoaded]);
  const changeSpeed = (next: number) => {
    setSpeed(next);
    void AsyncStorage.setItem(RATE_KEY, String(next));
  };
  const play = useCallback(() => {
    try {
      const atEnd =
        (end != null && status.currentTime >= end - 0.05) ||
        (status.duration > 0 && status.currentTime >= status.duration - 0.05);
      if (atEnd || status.currentTime < from) player.seekTo(from);
      ended.current = false;
      // Re-assert level and speed: a call or recording session can leave the player changed.
      fullVolume(player);
      player.setPlaybackRate?.(rate);
      player.play();
    } catch {
      Alert.alert(
        "Chưa phát được bài nghe",
        "Hãy kiểm tra kết nối hoặc thử tải lại bài.",
      );
    }
  }, [end, from, player, rate, status.currentTime, status.duration]);
  useEffect(() => {
    if (!autoPlay || autoStarted.current || !status.isLoaded) return;
    autoStarted.current = true;
    play();
  }, [autoPlay, play, status.isLoaded]);
  useEffect(() => {
    if (ended.current) return;
    const passedEnd =
      end != null && status.playing && status.currentTime >= end;
    if (passedEnd) player.pause();
    if (passedEnd || status.didJustFinish) {
      ended.current = true;
      onEndedRef.current?.();
    }
  }, [end, player, status.currentTime, status.didJustFinish, status.playing]);
  const shownTotal = end != null ? end - from : status.duration;
  const shownNow = Math.max(0, status.currentTime - from);
  const total = Math.max(0, shownTotal);
  const seek = (seconds: number) => {
    ended.current = false;
    try {
      void Promise.resolve(player.seekTo(from + seconds));
    } catch {
      // Ignore: the learner can try again.
    }
  };
  return (
    <GlassControls>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={status.playing ? "Tạm dừng" : "Phát bài nghe"}
            accessibilityState={{ disabled: locked && status.playing }}
            disabled={locked && status.playing}
            onPress={() => {
              if (status.playing) {
                if (!locked) player.pause();
              } else play();
            }}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: colors.navy,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {status.playing ? (
              <Pause color="white" size={22} />
            ) : (
              <Play color="white" size={22} />
            )}
          </Pressable>
          <View style={{ flex: 1 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Copy>{locked ? "Bài nghe (phát một lần)" : "Bài nghe"}</Copy>
              <Equalizer playing={status.playing} />
            </View>
            <Copy small muted>
              {status.isLoaded
                ? `${clock(Math.min(shownNow, total))} / ${clock(total)}`
                : "Đang chuẩn bị âm thanh…"}
            </Copy>
          </View>
          {!locked && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nghe lại từ đầu"
              style={{ padding: 12 }}
              onPress={() => {
                ended.current = false;
                player.seekTo(from);
              }}
            >
              <RotateCcw color={colors.navy} size={22} />
            </Pressable>
          )}
        </View>
        <AudioProgress
          position={Math.min(shownNow, total)}
          duration={status.isLoaded ? total : 0}
          disabled={locked}
          onSeek={seek}
        />
        {!locked && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {SPEEDS.map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                accessibilityLabel={`Tốc độ ${s} lần`}
                accessibilityState={{ selected: speed === s }}
                onPress={() => changeSpeed(s)}
                style={{
                  flex: 1,
                  minHeight: 44,
                  borderRadius: 14,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: speed === s ? colors.navy : colors.canvas,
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
        )}
      </View>
    </GlassControls>
  );
}
