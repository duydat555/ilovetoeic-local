import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Text } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { Button, Copy, Card, Title } from "./ui";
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
}: {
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
  return (
    <Card style={{ gap: 16 }}>
      <Title small>Nói theo câu mẫu</Title>
      <Copy muted>
        Đọc rõ từng từ. Kết quả phát âm sẽ được chấm từ giọng nói của bạn.
      </Copy>
      <LookupText
        sentence={text}
        style={{
          fontFamily: fonts.medium,
          fontSize: 17,
          lineHeight: 26,
          color: colors.navy,
        }}
      >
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
      {result && (
        <>
          <Title small>{result.score}/100</Title>
          <Copy>{result.heard}</Copy>
          {result.words
            .filter((w) => w.tip)
            .map((w) => (
              <Copy key={w.i}>
                {w.word}: {w.tip}
              </Copy>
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
        </>
      )}
      {error && <Copy>{error}</Copy>}
      <Button
        title={
          phase === "listening"
            ? "Dừng & chấm phát âm"
            : phase === "connecting"
              ? "Đang kết nối…"
              : phase === "scoring"
                ? "Đang chấm…"
                : "Bắt đầu nói"
        }
        disabled={phase === "connecting" || phase === "scoring"}
        onPress={() => {
          if (phase === "listening") {
            release();
            setPhase("scoring");
            socket.current?.send(JSON.stringify({ type: "stop" }));
          } else void start();
        }}
      />
    </Card>
  );
}
