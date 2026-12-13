import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { Button, Copy, Card } from "./ui";
import { Reveal } from "./motion";
import { KaraokeText, type KaraokeInfo } from "./listening/karaoke";
import {
  MicButton,
  ScoreRing,
  Wave,
  scoreTone,
} from "./listening/shadow-parts";
import { LookupText } from "./listening/notes";
import { useNativeMic } from "../audio/use-native-mic";
import { joinPcm } from "../audio/pcm";
import {
  MAX_REPLAY_BYTES,
  removeCachedFile,
  saveWavToCache,
} from "../audio/wav";
import { API_URL, getApiToken, errorMessage } from "../core/api";
import { colors, fonts } from "../core/theme";
import { listeningNative } from "../services/listening-native";
import {
  SHADOW_ERRORS,
  shadowErrorText,
} from "../../../packages/shared/src/listening-modes";
type Word = {
  i: number;
  word: string;
  state: string;
  score?: number;
  tip?: string;
};
type Score = { score: number; heard: string; words: Word[] };
/** Recording needs the iOS record category; playback goes back to normal (silent switch ignored) afterwards. */
const recordingMode = (on: boolean) =>
  setAudioModeAsync({ allowsRecording: on, playsInSilentMode: true }).catch(
    () => undefined,
  );
/**
 * Plays back the learner's own last attempt (a WAV in the cache) with the normal expo-audio player.
 * It pauses when the screen loses focus.
 */
function Replay({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  useFocusEffect(
    useCallback(
      () => () => {
        try {
          player.pause();
        } catch {
          /* player already released */
        }
      },
      [player],
    ),
  );
  const toggle = () => {
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      void Promise.resolve(player.seekTo(0)).then(() => player.play());
    } catch {
      /* the learner can press again */
    }
  };
  return (
    <Button
      title={status.playing ? "Dừng nghe lại" : "Nghe lại giọng mình"}
      secondary
      onPress={toggle}
    />
  );
}

export function Shadowing({
  text,
  setId,
  sentenceId,
  index,
  onSaved,
  karaoke,
}: {
  karaoke?: KaraokeInfo;
  text: string;
  setId: string;
  sentenceId: string;
  index: number;
  /** Called after the server stored the score (best score per sentence). */
  onSaved?: (score: number) => void;
}) {
  const socket = useRef<WebSocket | null>(null);
  const ready = useRef(false);
  const connectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<ArrayBuffer[]>([]);
  const [phase, setPhase] = useState("idle");
  const [result, setResult] = useState<Score | null>(null);
  const [words, setWords] = useState<Word[]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [xp, setXp] = useState(0);
  const recording = useRef(false);
  // PCM of the current attempt (16 kHz mono 16-bit) kept for "Nghe lại giọng mình".
  const attemptPcm = useRef<ArrayBuffer[]>([]);
  const attemptBytes = useRef(0);
  const [replayUri, setReplayUri] = useState<string | null>(null);
  const replayRef = useRef<string | null>(null);
  const mic = useNativeMic((pcm) => {
    if (attemptBytes.current + pcm.byteLength <= MAX_REPLAY_BYTES) {
      attemptPcm.current.push(pcm);
      attemptBytes.current += pcm.byteLength;
    }
    if (ready.current && socket.current?.readyState === 1)
      socket.current.send(pcm);
    else if (queue.current.length < 50) queue.current.push(pcm);
  });
  const micRef = useRef(mic);
  useEffect(() => {
    micRef.current = mic;
  });
  const release = () => {
    micRef.current.stop();
    if (recording.current) {
      recording.current = false;
      void recordingMode(false);
    }
  };
  const releaseRef = useRef(release);
  useEffect(() => {
    releaseRef.current = release;
  });
  const saveReplay = async () => {
    const pcm = attemptPcm.current;
    if (!pcm.length) return;
    try {
      const uri = await saveWavToCache(
        `shadow-replay-${Date.now()}.wav`,
        joinPcm(pcm),
      );
      removeCachedFile(replayRef.current);
      replayRef.current = uri;
      setReplayUri(uri);
    } catch {
      // Replay is optional: the score is still shown.
    }
  };
  const persist = async (score: Score) => {
    try {
      const res = await listeningNative.saveProgress({
        set_id: setId,
        mode: "shadowing",
        sentence_id: sentenceId,
        sentence_index: index,
        score: Math.max(0, Math.min(100, Math.round(score.score))),
        completed: score.score >= 70,
        hint_count: 0,
      });
      setSaved(true);
      setXp(Number(res?.xp) || 0);
      onSaved?.(score.score);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  useEffect(() => {
    // Only a real background stops the turn: the micro permission prompt makes the app "inactive".
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        socket.current?.close();
        releaseRef.current();
        setPhase("idle");
      }
    });
    return () => {
      sub.remove();
      socket.current?.close();
      releaseRef.current();
      if (connectTimer.current) clearTimeout(connectTimer.current);
      removeCachedFile(replayRef.current);
    };
  }, []);
  // Leaving the screen (e.g. to the dictionary) ends a live turn instead of recording in the background.
  useFocusEffect(
    useCallback(
      () => () => {
        socket.current?.close();
        releaseRef.current();
        setPhase((old) =>
          ["connecting", "listening", "scoring"].includes(old) ? "idle" : old,
        );
      },
      [],
    ),
  );
  const start = async () => {
    setError("");
    setPhase("connecting");
    setResult(null);
    setWords([]);
    setSaved(false);
    setXp(0);
    ready.current = false;
    queue.current = [];
    attemptPcm.current = [];
    attemptBytes.current = 0;
    removeCachedFile(replayRef.current);
    replayRef.current = null;
    setReplayUri(null);
    try {
      await recordingMode(true);
      recording.current = true;
      if (!(await mic.start())) {
        release();
        return;
      }
      const ws = new WebSocket(
        API_URL.replace(/^http/, "ws") + "/listening/shadow/ws",
      );
      socket.current = ws;
      connectTimer.current = setTimeout(() => {
        setError("Kết nối quá lâu. Hãy thử lại.");
        release();
        ws.close();
        setPhase("idle");
      }, 15000);
      ws.onopen = () =>
        ws.send(JSON.stringify({ type: "start", token: getApiToken(), text }));
      ws.onmessage = (e) => {
        if (typeof e.data !== "string") return;
        const event = JSON.parse(e.data);
        if (event.type === "ready") {
          if (connectTimer.current) clearTimeout(connectTimer.current);
          ready.current = true;
          setPhase("listening");
          queue.current.forEach((frame) => ws.send(frame));
          queue.current = [];
        }
        if (event.type === "partial") setWords(event.words || []);
        if (event.type === "final") {
          release();
          setResult(event);
          setWords(event.words || []);
          setPhase("done");
          void persist(event);
          void saveReplay();
          ws.close();
        }
        if (event.type === "timeout" || event.type === "error") {
          setError(
            event.type === "timeout"
              ? SHADOW_ERRORS.timeout
              : event.code && SHADOW_ERRORS[event.code]
                ? SHADOW_ERRORS[event.code]
                : event.message || shadowErrorText(null),
          );
          release();
          setPhase("idle");
          ws.close();
        }
      };
      ws.onerror = () => {
        setError("Chưa kết nối được phòng luyện nói.");
        release();
        setPhase("idle");
      };
      ws.onclose = () => {
        release();
        ready.current = false;
        if (connectTimer.current) clearTimeout(connectTimer.current);
        setPhase((old) =>
          ["connecting", "listening", "scoring"].includes(old) ? "idle" : old,
        );
      };
    } catch (e) {
      release();
      setError(errorMessage(e));
      setPhase("idle");
    }
  };
  const busy = phase === "connecting" || phase === "scoring";
  const isRecording = phase === "listening";
  const micLabel = isRecording
    ? "Dừng & chấm phát âm"
    : phase === "connecting"
      ? "Đang kết nối…"
      : phase === "scoring"
        ? "Đang chấm…"
        : result
          ? "Nói lại"
          : "Bắt đầu nói";
  const textStyle = {
    fontFamily: fonts.medium,
    fontSize: 20,
    lineHeight: 30,
    color: colors.navy,
  } as const;
  const tone = result ? scoreTone(result.score) : null;
  return (
    <Card style={{ gap: 16, padding: 18 }}>
      <Text
        style={{
          fontFamily: fonts.bold,
          fontSize: 13,
          letterSpacing: 0.6,
          color: colors.muted,
        }}
      >
        NÓI THEO CÂU MẪU
      </Text>
      {karaoke?.playing && words.length === 0 ? (
        <KaraokeText
          words={karaoke.words}
          timings={karaoke.timings}
          time={karaoke.time}
          style={textStyle}
        />
      ) : (
        <LookupText sentence={text} style={textStyle}>
          {words.length === 0
            ? text
            : words.map((w) => (
                <Text
                  key={w.i}
                  style={{
                    color:
                      w.state === "ok"
                        ? colors.green
                        : w.state === "bad"
                          ? colors.red
                          : w.state === "current"
                            ? colors.navy
                            : colors.muted,
                    textDecorationLine:
                      w.state === "current" ? "underline" : "none",
                  }}
                >
                  {w.word}{" "}
                </Text>
              ))}
        </LookupText>
      )}
      <View style={{ alignItems: "center", gap: 6 }}>
        {isRecording ? <Wave active /> : null}
        <MicButton
          recording={isRecording}
          busy={busy}
          label={micLabel}
          onPress={() => {
            if (isRecording) {
              release();
              setPhase("scoring");
              socket.current?.send(JSON.stringify({ type: "stop" }));
            } else void start();
          }}
        />
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            fontFamily: fonts.medium,
            fontSize: 14,
            color: colors.textSecondary,
          }}
        >
          {isRecording
            ? "Đang nghe bạn nói… chạm để dừng"
            : micLabel === "Bắt đầu nói"
              ? "Chạm micro rồi đọc rõ từng từ"
              : micLabel}
        </Text>
      </View>
      {result && tone && (
        <Reveal style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <ScoreRing score={Math.round(result.score)} />
            <View style={{ flex: 1, gap: 6 }}>
              <View
                style={{
                  alignSelf: "flex-start",
                  paddingHorizontal: 12,
                  minHeight: 28,
                  borderRadius: 14,
                  backgroundColor: tone.soft,
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 13,
                    color: tone.color,
                  }}
                >
                  {tone.label}
                </Text>
              </View>
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 14,
                  lineHeight: 20,
                  color: colors.textSecondary,
                }}
              >
                Bạn đọc: {result.heard || "…"}
              </Text>
            </View>
          </View>
          {result.words
            .filter((w) => w.tip)
            .map((w) => (
              <View
                key={w.i}
                style={{
                  flexDirection: "row",
                  gap: 8,
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.softRed,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 14,
                    color: colors.red,
                  }}
                >
                  {w.word}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    fontFamily: fonts.regular,
                    fontSize: 14,
                    lineHeight: 20,
                    color: colors.navy,
                  }}
                >
                  {w.tip}
                </Text>
              </View>
            ))}
          {replayUri && <Replay key={replayUri} uri={replayUri} />}
          <Copy muted>{saved ? "Đã lưu tiến độ" : "Chưa lưu tiến độ"}</Copy>
          {saved && xp > 0 && (
            <Card color={colors.softYellow} style={{ padding: 12 }}>
              <Copy>+{xp} XP</Copy>
            </Card>
          )}
          {!saved && (
            <Button title="Thử lưu lại" onPress={() => void persist(result)} />
          )}
        </Reveal>
      )}
      {error && (
        <View
          style={{
            padding: 12,
            borderRadius: 14,
            backgroundColor: colors.softRed,
          }}
        >
          <Copy>{error}</Copy>
        </View>
      )}
    </Card>
  );
}
