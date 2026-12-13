import React, { useEffect, useRef, useState } from "react";
import { Alert, Linking, View } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { ExternalLink, Play } from "lucide-react-native";
import { ActionButton, ActionRow } from "../actions";
import { PressableScale as Pressable } from "../motion";
import { colors } from "../../core/theme";
import {
  youTubeThumbnail,
  youTubeWatchUrl,
} from "../../../../packages/shared/src/listening-modes";

/**
 * YouTube cannot be embedded without a web view: show the thumbnail and open the
 * video in YouTube (app or browser) at the sentence's start time.
 */
export function YouTubeCard({ id, start }: { id: string; start: number }) {
  const [failed, setFailed] = useState(false);
  const open = () =>
    Linking.openURL(youTubeWatchUrl(id, start)).catch(() =>
      Alert.alert(
        "Chưa mở được YouTube",
        "Hãy kiểm tra kết nối hoặc mở YouTube rồi thử lại.",
      ),
    );
  return (
    <View style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Xem video trên YouTube"
        onPress={open}
        style={{
          borderRadius: 18,
          overflow: "hidden",
          backgroundColor: colors.hero,
          aspectRatio: 16 / 9,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {!failed && (
          <Image
            source={{ uri: youTubeThumbnail(id) }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            }}
            contentFit="cover"
            onError={() => setFailed(true)}
          />
        )}
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: "rgba(17,35,74,0.85)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Play color="white" size={26} />
        </View>
      </Pressable>
      <ActionRow>
        <ActionButton
          title="Xem trên YouTube"
          icon={ExternalLink}
          onPress={open}
        />
      </ActionRow>
    </View>
  );
}

function seekTo(player: VideoPlayer, seconds: number) {
  player.currentTime = Math.max(0, seconds);
}

/** Uploaded video file (mp4/webm/mov/m4v): plays the sentence from `start` and pauses at `end`. */
export function LessonVideo({
  uri,
  start,
  end,
}: {
  uri: string;
  start: number;
  end?: number | null;
}) {
  const [initialUri] = useState(uri);
  const loaded = useRef(uri);
  const endRef = useRef(end);
  useEffect(() => {
    endRef.current = end;
  }, [end]);
  const player = useVideoPlayer(initialUri, (p) => {
    p.timeUpdateEventInterval = 0.1;
    p.loop = false;
  });
  useEffect(() => {
    if (loaded.current === uri) return;
    loaded.current = uri;
    try {
      void player.replaceAsync(uri);
    } catch {
      // Keep the previous source; the learner can still use the audio controls.
    }
  }, [player, uri]);
  // New sentence: jump to its start and wait for the learner to press play.
  useEffect(() => {
    try {
      player.pause();
      seekTo(player, start);
    } catch {
      // Not loaded yet.
    }
  }, [player, start, uri]);
  useEffect(() => {
    const sub = player.addListener("timeUpdate", ({ currentTime }) => {
      const stop = endRef.current;
      if (stop != null && stop > 0 && player.playing && currentTime >= stop)
        player.pause();
    });
    return () => sub.remove();
  }, [player]);
  return (
    <View style={{ gap: 12 }}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        style={{
          width: "100%",
          aspectRatio: 16 / 9,
          borderRadius: 18,
          backgroundColor: colors.hero,
        }}
      />
      <ActionRow>
        <ActionButton
          title="Phát câu này"
          icon={Play}
          onPress={() => {
            try {
              seekTo(player, start);
              player.play();
            } catch {
              Alert.alert(
                "Chưa phát được video",
                "Hãy kiểm tra kết nối rồi thử lại.",
              );
            }
          }}
        />
      </ActionRow>
    </View>
  );
}

export function CoverImage({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      source={{ uri }}
      accessibilityIgnoresInvertColors
      style={{
        width: "100%",
        aspectRatio: 16 / 9,
        borderRadius: 18,
        backgroundColor: colors.canvas,
      }}
      contentFit="cover"
      onError={() => setFailed(true)}
    />
  );
}
