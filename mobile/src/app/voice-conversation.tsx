import React, { useEffect, useRef, useReducer, useState } from "react";
import { Alert, AppState, Platform } from "react-native";
import { useLocalSearchParams, usePreventRemove } from "expo-router";
import { Detail } from "../components/detail";
import { VoiceSettingsSheet } from "../components/voice-settings-sheet";
import {
  DEFAULT_VOICE_SETTINGS,
  MODE_OPTIONS,
  loadVoiceSettings,
  saveVoiceSettings,
  toStartSettings,
  type VoiceSettings,
} from "../features/voice-settings";
import { useSession } from "../core/session";
import { Card, Copy, Title, Button } from "../components/ui";
import {
  useNativeMic,
  requestMicPermission,
  MIC_DENIED,
} from "../audio/use-native-mic";
import { base64 } from "../audio/pcm";
import { API_URL, getApiToken, errorMessage } from "../core/api";
import { pcmOutput } from "../../modules/toeic-native";
import {
  voiceReducer,
  initialVoiceState,
  type AgentState,
  type ServerEvent,
} from "../features/voice-reducer";

const OPEN = 1;

export default function VoiceConversation() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [state, dispatch] = useReducer(voiceReducer, initialVoiceState);
  const { user } = useSession();
  const [settings, setSettings] = useState<VoiceSettings>(
    DEFAULT_VOICE_SETTINGS,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const touched = useRef(false);
  useEffect(() => {
    let cancelled = false;
    void loadVoiceSettings(user?.id).then((stored) => {
      if (!cancelled && !touched.current) setSettings(stored);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const changeSettings = (next: VoiceSettings) => {
    touched.current = true;
    setSettings(next);
    void saveVoiceSettings(user?.id, next);
  };
  const socket = useRef<WebSocket | null>(null);
  const muted = useRef(false);
  const agent = useRef<AgentState>("idle");
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    agent.current = state.agent;
  }, [state.agent]);
  const mic = useNativeMic((pcm) => {
    if (muted.current) return;
    // Android has no echo cancellation on this capture path yet, so the assistant would hear itself:
    // hold the uplink while it speaks (interim; the learner cannot interrupt on Android).
    if (Platform.OS === "android" && agent.current === "ai-speaking") return;
    if (socket.current?.readyState === OPEN) socket.current.send(pcm);
  });
  const stopAll = () => {
    mic.stop();
    const ws = socket.current;
    socket.current = null;
    if (ws) {
      ws.onclose = null;
      ws.onerror = null;
      ws.onmessage = null;
      ws.close();
    }
    void pcmOutput.close();
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  // Leaves without waiting for the summary (screen closed or app sent to background).
  const leave = () => {
    if (socket.current?.readyState === OPEN)
      socket.current.send(JSON.stringify({ type: "end" }));
    stopAll();
  };
  useEffect(() => {
    alive.current = true;
    const sub = AppState.addEventListener("change", (v) => {
      // "inactive" also fires for the microphone prompt and Control Centre: only a real background ends the talk.
      if (v === "background" && socket.current) {
        leave();
        dispatch({ type: "reset" });
      }
    });
    return () => {
      alive.current = false;
      sub.remove();
      leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const live = ["connecting", "live", "ending"].includes(state.phase);
  usePreventRemove(live, ({ repeat }) =>
    Alert.alert(
      "Kết thúc cuộc trò chuyện?",
      "Những gì đã nói vẫn được lưu vào lịch sử.",
      [
        { text: "Nói tiếp", style: "cancel" },
        {
          text: "Kết thúc",
          style: "destructive",
          onPress: () => {
            leave();
            dispatch({ type: "reset" });
            repeat();
          },
        },
      ],
    ),
  );
  const start = async () => {
    dispatch({ type: "connect" });
    let granted = false;
    try {
      granted = await requestMicPermission();
    } catch {
      granted = false;
    }
    if (!alive.current) return;
    if (!granted) {
      dispatch({ type: "local_error", message: MIC_DENIED, code: "mic" });
      return;
    }
    try {
      const ws = new WebSocket(API_URL.replace(/^http/, "ws") + "/ai/voice/ws");
      socket.current = ws;
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "start",
            token: getApiToken(),
            settings: toStartSettings(settings, id),
          }),
        );
        mic.start().catch((e) => {
          stopAll();
          dispatch({
            type: "local_error",
            message: errorMessage(e) || MIC_DENIED,
            code: "mic",
          });
        });
      };
      ws.onmessage = (e) => {
        if (e.data instanceof ArrayBuffer) {
          void pcmOutput.enqueue(base64(e.data.slice(4))).catch((error) => {
            stopAll();
            dispatch({
              type: "local_error",
              message: errorMessage(error),
              code: "audio",
            });
          });
          return;
        }
        try {
          const event = JSON.parse(e.data) as ServerEvent;
          if (
            event.type === "interrupted" ||
            (event.type === "state" && event.value === "user-speaking")
          )
            void pcmOutput.flush();
          dispatch({ type: "event", event });
          if (event.type === "summary") stopAll();
        } catch {
          /* Ignore malformed frames. */
        }
      };
      ws.onerror = () => {
        stopAll();
        dispatch({
          type: "local_error",
          message: "Chưa kết nối được cuộc trò chuyện. Hãy thử lại.",
        });
      };
      ws.onclose = () => {
        mic.stop();
        socket.current = null;
        dispatch({ type: "socket_closed" });
      };
    } catch (e) {
      stopAll();
      dispatch({ type: "local_error", message: errorMessage(e) });
    }
  };
  const finish = () => {
    mic.stop();
    void pcmOutput.flush();
    dispatch({ type: "ending" });
    if (socket.current?.readyState === OPEN)
      socket.current.send(JSON.stringify({ type: "end" }));
    timer.current = setTimeout(() => {
      stopAll();
      dispatch({
        type: "local_error",
        message: "Chưa nhận được tổng kết. Bạn có thể xem lại trong lịch sử.",
      });
    }, 100000);
  };
  const labels: Record<string, string> = {
    connecting: "Đang kết nối…",
    listening: "Đang lắng nghe",
    "user-speaking": "Mời bạn nói",
    thinking: "Đang suy nghĩ…",
    "ai-speaking": "Trợ lý đang nói",
    muted: "Đã tắt micro",
    idle: "Sẵn sàng",
  };
  return (
    <Detail title="Trò chuyện giọng nói" auth>
      <Card style={{ gap: 16 }}>
        <Title small>{labels[state.agent] || "Cùng luyện nói"}</Title>
        <Copy muted>
          Giọng nói được xử lý khi bạn bắt đầu. Kết thúc cuộc trò chuyện để lưu
          vào lịch sử.
        </Copy>
        {Platform.OS === "android" && live && (
          <Copy muted small>
            Khi trợ lý đang nói, micro tạm dừng. Hãy đợi trợ lý nói xong rồi trả
            lời nhé.
          </Copy>
        )}
        <Copy muted>
          {MODE_OPTIONS.find((o) => o.value === settings.mode)?.label}
          {settings.mode === "assistant"
            ? ""
            : " · giọng nói và phong cách theo cài đặt"}
        </Copy>
        <Button
          title="Cài đặt trò chuyện"
          secondary
          onPress={() => setSettingsOpen(true)}
        />
        <Button
          title={live ? "Kết thúc cuộc trò chuyện" : "Bắt đầu trò chuyện"}
          disabled={state.phase === "ending"}
          onPress={() => (live ? finish() : void start())}
        />
        {live && (
          <Button
            title={state.muted ? "Bật micro" : "Tắt micro"}
            secondary
            onPress={() => {
              muted.current = !muted.current;
              dispatch({ type: "mute", value: muted.current });
              if (socket.current?.readyState === OPEN)
                socket.current.send(
                  JSON.stringify({ type: "mute", value: muted.current }),
                );
            }}
          />
        )}
        {!!state.error && <Copy>{state.error}</Copy>}
        {!!state.notice && <Copy muted>{state.notice}</Copy>}
      </Card>
      {!settings.captions && live && (
        <Card>
          <Copy muted>Phụ đề đang tắt. Bạn có thể bật lại trong cài đặt.</Copy>
        </Card>
      )}
      {state.entries
        .filter((e) => settings.captions || !live || e.role === "user")
        .map((e) => (
          <Card key={e.id} style={{ gap: 8 }}>
            <Copy muted small>
              {e.role === "user" ? "Bạn" : "Trợ lý"}
            </Copy>
            <Copy>{e.text}</Copy>
          </Card>
        ))}
      <VoiceSettingsSheet
        visible={settingsOpen}
        settings={settings}
        live={live}
        onChange={changeSettings}
        onClose={() => setSettingsOpen(false)}
      />
      {state.summary && (
        <Card style={{ gap: 12 }}>
          <Title small>Tổng kết buổi nói</Title>
          <Copy>
            {state.summary.turns} lượt ·{" "}
            {Math.round(state.summary.durationSeconds / 60)} phút
          </Copy>
          {state.summary.mistakes.map((m, i) => (
            <Copy key={i}>
              {m.original} → {m.better}
              {"\n"}
              {m.note}
            </Copy>
          ))}
          {state.summary.newWords.map((w, i) => (
            <Copy key={i}>
              {w.word} · {w.meaning_vi}
            </Copy>
          ))}
          {!!state.summary.tip && <Copy>{state.summary.tip}</Copy>}
        </Card>
      )}
    </Detail>
  );
}
