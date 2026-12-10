import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { Image } from "expo-image";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Pause, Play, RotateCcw } from "lucide-react-native";
import { Copy } from "./ui";
import { GlassControls } from "./glass-controls";
import { colors } from "../core/theme";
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
  const play = useCallback(() => {
    try {
      const atEnd =
        (end != null && status.currentTime >= end - 0.05) ||
        (status.duration > 0 && status.currentTime >= status.duration - 0.05);
      if (atEnd || status.currentTime < from) player.seekTo(from);
      ended.current = false;
      player.play();
    } catch {
      Alert.alert(
        "Chưa phát được bài nghe",
        "Hãy kiểm tra kết nối hoặc thử tải lại bài.",
      );
    }
  }, [end, from, player, status.currentTime, status.duration]);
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
  return (
    <GlassControls>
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
          <Copy>{locked ? "Bài nghe (phát một lần)" : "Bài nghe"}</Copy>
          <Copy small muted>
            {status.isLoaded
              ? `${Math.floor(shownNow)} / ${Math.floor(Math.max(0, shownTotal))} giây`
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
    </GlassControls>
  );
}
