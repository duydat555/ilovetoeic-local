import React, { useEffect, useRef, useReducer, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  Stack,
  router,
  useLocalSearchParams,
  usePathname,
  usePreventRemove,
} from "expo-router";
import {
  ArrowUp,
  Captions,
  CaptionsOff,
  ChevronLeft,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Settings2,
} from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PressableScale as Pressable } from "../components/motion";
import { VoiceOrb } from "../components/voice-orb";
import { useFeatureFlags, featureForPath } from "../core/features";
import { colors, fonts } from "../core/theme";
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
import { requestMicPermission, MIC_DENIED } from "../audio/use-native-mic";
import { useCallMic } from "../audio/use-call-mic";
import { base64 } from "../audio/pcm";
import { micBlockedReason } from "../audio/mic-support";
import { API_URL, getApiToken, errorMessage } from "../core/api";
import { pcmOutput } from "../../modules/toeic-native";
import {
  voiceReducer,
  initialVoiceState,
  hasConversation,
  type AgentState,
  type ServerEvent,
} from "../features/voice-reducer";

const OPEN = 1;
const MAX_TEXT = 500;

/** 75 -> "1:15" */
export const formatClock = (total: number) => {
  const s = Math.max(0, Math.floor(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Loudness 0..1 of a PCM16 frame (RMS, lightly boosted so ordinary speech moves the orb). */
export function pcmLevel(buf: ArrayBuffer): number {
  const n = Math.floor(buf.byteLength / 2);
  if (!n) return 0;
  const samples = new Int16Array(buf, 0, n);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += samples[i] * samples[i];
  return Math.min(1, (Math.sqrt(sum / n) / 32768) * 5);
}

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
  const [noMic, setNoMic] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [draft, setDraft] = useState("");
  const [closing, setClosing] = useState(false);
  const [level] = useState(() => new Animated.Value(0));
  const lastLevel = useRef(0);
  const pushLevel = (buf: ArrayBuffer) => {
    const now = Date.now();
    if (now - lastLevel.current < 70) return;
    lastLevel.current = now;
    Animated.timing(level, {
      toValue: pcmLevel(buf),
      duration: 90,
      useNativeDriver: true,
    }).start();
  };
  const socket = useRef<WebSocket | null>(null);
  const muted = useRef(false);
  const agent = useRef<AgentState>("idle");
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    agent.current = state.agent;
  }, [state.agent]);
  const mic = useCallMic((pcm) => {
    if (muted.current) return;
    pushLevel(pcm);
    // Android has no echo cancellation on this capture path yet, so the assistant would hear itself:
    // hold the uplink while it speaks (interim; the learner cannot interrupt on Android).
    if (Platform.OS === "android" && agent.current === "ai-speaking") return;
    if (socket.current?.readyState === OPEN) socket.current.send(pcm);
  });
  const stopAll = () => {
    mic.stop();
    level.setValue(0);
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
  useEffect(() => {
    if (state.phase !== "live") return;
    const from = Date.now();
    const id = setInterval(
      () => setSeconds(Math.floor((Date.now() - from) / 1000)),
      500,
    );
    return () => clearInterval(id);
  }, [state.phase]);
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
    // A phone without a usable microphone (the iOS Simulator) still talks: the learner types and the
    // assistant answers aloud. The microphone itself is never touched there (it crashes the app).
    const textOnly = !!micBlockedReason();
    setNoMic(textOnly);
    setSeconds(0);
    setDraft("");
    dispatch({ type: "connect" });
    let granted = textOnly;
    if (!textOnly) {
      try {
        granted = await requestMicPermission();
      } catch {
        granted = false;
      }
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
        if (!textOnly)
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
          pushLevel(e.data.slice(4));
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
    // Nothing was said: there is no review to wait for, so just close the call.
    if (!hasConversation(state)) {
      leave();
      dispatch({ type: "reset" });
      return;
    }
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
  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace("/(tabs)" as never);
  // "Đóng, không cần tổng kết": drop the call; leave once the leave guard is off.
  useEffect(() => {
    if (closing && !live) goBack();
  }, [closing, live]);
  const closeWithoutSummary = () => {
    leave();
    dispatch({ type: "reset" });
    setClosing(true);
  };
  const sendText = () => {
    const text = draft.trim();
    if (!text || socket.current?.readyState !== OPEN) return;
    void pcmOutput.flush();
    socket.current.send(JSON.stringify({ type: "text", text }));
    setDraft("");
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
  const captions = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const insets = useSafeAreaInsets();
  const mode = MODE_OPTIONS.find((o) => o.value === settings.mode);
  const toggleMute = () => {
    muted.current = !muted.current;
    dispatch({ type: "mute", value: muted.current });
    if (socket.current?.readyState === OPEN)
      socket.current.send(
        JSON.stringify({ type: "mute", value: muted.current }),
      );
  };
  const shown = state.entries.filter(
    (e) => settings.captions || !live || e.role === "user",
  );
  const summary = state.summary;
  const again = () => {
    dispatch({ type: "reset" });
    void start();
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.hero }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Round label="Quay lại" size={44} onPress={goBack} tone="glass">
          <ChevronLeft color="white" size={24} />
        </Round>
        {state.phase === "live" && (
          <Text
            accessibilityLabel="Thời gian trò chuyện"
            style={{
              fontFamily: fonts.medium,
              fontSize: 16,
              color: "#DDE5F2",
              fontVariant: ["tabular-nums"],
            }}
          >
            {formatClock(seconds)}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => setSettingsOpen(true)}
          style={{
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 14,
            borderRadius: 22,
            backgroundColor: GLASS,
          }}
        >
          <Settings2 color="white" size={18} />
          <Text
            style={{ fontFamily: fonts.medium, fontSize: 14, color: "white" }}
          >
            Cài đặt trò chuyện
          </Text>
        </Pressable>
      </View>

      <Gate>
        {summary ? (
          <ScrollView
            contentContainerStyle={{
              padding: 20,
              paddingBottom: insets.bottom + 24,
              gap: 14,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{ fontFamily: fonts.bold, fontSize: 28, color: "white" }}
            >
              Tổng kết buổi nói
            </Text>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <Stat value={String(summary.turns)} label="lượt trao đổi" />
              <Stat
                value={String(
                  Math.max(1, Math.round(summary.durationSeconds / 60)),
                )}
                label="phút"
              />
            </View>
            {!summary.available && (
              <Panel>
                <Body>
                  Chưa viết được nhận xét lần này. Bạn có thể xem lại trong lịch
                  sử.
                </Body>
              </Panel>
            )}
            {summary.available &&
              summary.mistakes.length === 0 &&
              summary.newWords.length === 0 &&
              !summary.tip && (
                <Panel>
                  <Body>Bạn nói khá trơn tru, chưa có điểm nào cần sửa.</Body>
                </Panel>
              )}
            {summary.mistakes.length > 0 && (
              <Panel title="Câu nên sửa">
                {summary.mistakes.map((m, i) => (
                  <View key={i} style={{ gap: 2 }}>
                    <Text
                      style={{
                        fontFamily: fonts.regular,
                        fontSize: 15,
                        color: colors.red,
                        textDecorationLine: "line-through",
                      }}
                    >
                      {m.original}
                    </Text>
                    <Text
                      style={{
                        fontFamily: fonts.medium,
                        fontSize: 16,
                        color: "#1F7A4D",
                      }}
                    >
                      {m.better}
                    </Text>
                    {!!m.note && <Note>{m.note}</Note>}
                  </View>
                ))}
              </Panel>
            )}
            {summary.newWords.length > 0 && (
              <Panel title="Từ mới">
                {summary.newWords.map((w, i) => (
                  <View
                    key={i}
                    style={{
                      flexDirection: "row",
                      gap: 8,
                      alignItems: "baseline",
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.bold,
                        fontSize: 16,
                        color: colors.navy,
                      }}
                    >
                      {w.word}
                    </Text>
                    <Text
                      style={{
                        flex: 1,
                        fontFamily: fonts.regular,
                        fontSize: 15,
                        color: colors.textSecondary,
                      }}
                    >
                      {w.meaning_vi}
                    </Text>
                  </View>
                ))}
              </Panel>
            )}
            {!!summary.tip && (
              <Panel title="Gợi ý cho lần sau" tone="yellow">
                <Body>{summary.tip}</Body>
              </Panel>
            )}
            {shown.length > 0 && (
              <Panel title="Lời thoại">
                {shown.map((e) => (
                  <View key={e.id} style={{ gap: 2 }}>
                    <Note>{e.role === "user" ? "Bạn" : "Trợ lý"}</Note>
                    <Body>{e.text}</Body>
                  </View>
                ))}
              </Panel>
            )}
            <View style={{ flexDirection: "row", gap: 12, marginTop: 4 }}>
              <Pressable
                accessibilityRole="button"
                onPress={goBack}
                style={{
                  flex: 1,
                  minHeight: 52,
                  borderRadius: 26,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: GLASS,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.medium,
                    fontSize: 16,
                    color: "white",
                  }}
                >
                  Xong
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={again}
                style={{
                  flex: 1.4,
                  minHeight: 52,
                  borderRadius: 26,
                  flexDirection: "row",
                  gap: 8,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.yellow,
                }}
              >
                <RotateCcw color={colors.navy} size={18} />
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 16,
                    color: colors.navy,
                  }}
                >
                  Nói tiếp
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>
            <View
              style={{
                alignItems: "center",
                paddingHorizontal: 20,
                paddingTop: 8,
              }}
            >
              {live && (
                <Text
                  style={{
                    fontFamily: fonts.medium,
                    fontSize: 15,
                    color: "#B9C6E0",
                  }}
                >
                  {mode?.label}
                </Text>
              )}
              <Text
                accessibilityRole="header"
                accessibilityLiveRegion="polite"
                style={{
                  marginTop: 4,
                  fontFamily: fonts.bold,
                  fontSize: 26,
                  lineHeight: 34,
                  color: "white",
                  textAlign: "center",
                }}
              >
                {labels[state.agent] || "Cùng luyện nói"}
              </Text>
            </View>
            <View
              style={{
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                marginTop: 4,
              }}
            >
              <VoiceOrb state={state.agent} size={200} level={level} />
            </View>

            <View style={{ flex: 1, paddingHorizontal: 20 }}>
              {!live && state.phase !== "connecting" && (
                <View style={{ gap: 12 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      gap: 8,
                      justifyContent: "center",
                    }}
                  >
                    {MODE_OPTIONS.map((o) => (
                      <Pressable
                        key={o.value}
                        accessibilityRole="radio"
                        accessibilityState={{
                          selected: settings.mode === o.value,
                        }}
                        onPress={() =>
                          changeSettings({ ...settings, mode: o.value })
                        }
                        style={{
                          minHeight: 44,
                          paddingHorizontal: 14,
                          justifyContent: "center",
                          borderRadius: 22,
                          backgroundColor:
                            settings.mode === o.value ? colors.yellow : GLASS,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: fonts.medium,
                            fontSize: 14,
                            color:
                              settings.mode === o.value ? colors.navy : "white",
                          }}
                        >
                          {o.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text
                    style={{
                      textAlign: "center",
                      fontFamily: fonts.regular,
                      fontSize: 14,
                      lineHeight: 20,
                      color: "#B9C6E0",
                    }}
                  >
                    {mode?.hint}
                  </Text>
                </View>
              )}
              {noMic && live && (
                <Text
                  style={{
                    textAlign: "center",
                    fontFamily: fonts.regular,
                    fontSize: 13,
                    lineHeight: 18,
                    color: "#B9C6E0",
                  }}
                >
                  Máy này không có micro nên bạn gõ câu hỏi ở dưới, trợ lý vẫn
                  trả lời bằng giọng nói.
                </Text>
              )}
              {Platform.OS === "android" && live && (
                <Text
                  style={{
                    textAlign: "center",
                    fontFamily: fonts.regular,
                    fontSize: 13,
                    color: "#B9C6E0",
                  }}
                >
                  Khi trợ lý đang nói, micro tạm dừng. Hãy đợi trợ lý nói xong
                  rồi trả lời nhé.
                </Text>
              )}
              {!!state.error && (
                <View
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: colors.softRed,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 15,
                      color: colors.red,
                    }}
                  >
                    {state.error}
                  </Text>
                </View>
              )}
              {!!state.notice && (
                <Text
                  style={{
                    marginTop: 8,
                    textAlign: "center",
                    fontFamily: fonts.regular,
                    fontSize: 14,
                    color: "#B9C6E0",
                  }}
                >
                  {state.notice}
                </Text>
              )}
              {live && !settings.captions && (
                <Text
                  style={{
                    marginTop: 12,
                    textAlign: "center",
                    fontFamily: fonts.regular,
                    fontSize: 14,
                    color: "#B9C6E0",
                  }}
                >
                  Phụ đề đang tắt. Bạn có thể bật lại bằng nút phụ đề.
                </Text>
              )}
              {shown.length > 0 && (
                <ScrollView
                  style={{ marginTop: 12 }}
                  contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
                  ref={captions}
                  onContentSizeChange={() =>
                    captions.current?.scrollToEnd({ animated: true })
                  }
                >
                  {shown.slice(-6).map((e) => (
                    <View
                      key={e.id}
                      style={{
                        alignSelf:
                          e.role === "user" ? "flex-end" : "flex-start",
                        maxWidth: "88%",
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 18,
                        backgroundColor:
                          e.role === "user" ? colors.yellow : GLASS,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: fonts.regular,
                          fontSize: 16,
                          lineHeight: 22,
                          color: e.role === "user" ? colors.navy : "white",
                        }}
                      >
                        {e.text}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
              )}
            </View>

            <View
              style={{
                paddingHorizontal: 20,
                paddingTop: 12,
                paddingBottom: insets.bottom + 20,
              }}
            >
              {live ? (
                <View style={{ gap: 14 }}>
                  {state.phase === "live" && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <TextInput
                        accessibilityLabel="Gõ câu hỏi cho trợ lý"
                        value={draft}
                        onChangeText={(v) => setDraft(v.slice(0, MAX_TEXT))}
                        onSubmitEditing={sendText}
                        returnKeyType="send"
                        maxLength={MAX_TEXT}
                        autoComplete="off"
                        placeholder="Hoặc gõ câu hỏi ở đây"
                        placeholderTextColor="#B9C6E0"
                        style={{
                          flex: 1,
                          minHeight: 48,
                          paddingHorizontal: 18,
                          borderRadius: 24,
                          backgroundColor: GLASS,
                          color: "white",
                          fontFamily: fonts.regular,
                          fontSize: 16,
                        }}
                      />
                      {!!draft.trim() && (
                        <Round
                          label="Gửi câu hỏi"
                          size={48}
                          tone="white"
                          onPress={sendText}
                        >
                          <ArrowUp color={colors.navy} size={22} />
                        </Round>
                      )}
                    </View>
                  )}
                  <View
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-around",
                      alignItems: "flex-start",
                    }}
                  >
                    {!noMic && (
                      <Control label={state.muted ? "Bật micro" : "Tắt micro"}>
                        <Round
                          label={state.muted ? "Bật micro" : "Tắt micro"}
                          size={64}
                          tone={state.muted ? "white" : "glass"}
                          onPress={toggleMute}
                        >
                          {state.muted ? (
                            <MicOff color={colors.navy} size={26} />
                          ) : (
                            <Mic color="white" size={26} />
                          )}
                        </Round>
                      </Control>
                    )}
                    <Control label="Kết thúc">
                      <Round
                        label="Kết thúc cuộc trò chuyện"
                        size={72}
                        tone="red"
                        disabled={state.phase === "ending"}
                        onPress={finish}
                      >
                        <PhoneOff color="white" size={28} />
                      </Round>
                    </Control>
                    <Control
                      label={settings.captions ? "Ẩn phụ đề" : "Hiện phụ đề"}
                    >
                      <Round
                        label={settings.captions ? "Ẩn phụ đề" : "Hiện phụ đề"}
                        size={64}
                        tone={settings.captions ? "glass" : "white"}
                        onPress={() =>
                          changeSettings({
                            ...settings,
                            captions: !settings.captions,
                          })
                        }
                      >
                        {settings.captions ? (
                          <Captions color="white" size={26} />
                        ) : (
                          <CaptionsOff color={colors.navy} size={26} />
                        )}
                      </Round>
                    </Control>
                  </View>
                  {state.phase === "ending" && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={closeWithoutSummary}
                      style={{
                        minHeight: 44,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: fonts.medium,
                          fontSize: 15,
                          color: "#DDE5F2",
                          textDecorationLine: "underline",
                        }}
                      >
                        Đóng, không cần tổng kết
                      </Text>
                    </Pressable>
                  )}
                </View>
              ) : state.phase === "error" ? (
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={goBack}
                    style={{
                      flex: 1,
                      minHeight: 56,
                      borderRadius: 28,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: GLASS,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.medium,
                        fontSize: 16,
                        color: "white",
                      }}
                    >
                      Đóng
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Thử lại"
                    onPress={() => void start()}
                    style={{
                      flex: 1.6,
                      minHeight: 56,
                      borderRadius: 28,
                      flexDirection: "row",
                      gap: 8,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: colors.yellow,
                    }}
                  >
                    <RotateCcw color={colors.navy} size={20} />
                    <Text
                      style={{
                        fontFamily: fonts.bold,
                        fontSize: 17,
                        color: colors.navy,
                      }}
                    >
                      Thử lại
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Bắt đầu trò chuyện"
                  disabled={
                    state.phase === "ending" || state.phase === "connecting"
                  }
                  onPress={() => void start()}
                  style={{
                    minHeight: 60,
                    borderRadius: 30,
                    flexDirection: "row",
                    gap: 10,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors.yellow,
                    opacity: state.phase === "connecting" ? 0.6 : 1,
                  }}
                >
                  <Mic color={colors.navy} size={24} />
                  <Text
                    style={{
                      fontFamily: fonts.bold,
                      fontSize: 18,
                      color: colors.navy,
                    }}
                  >
                    Bắt đầu trò chuyện
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      </Gate>
      <VoiceSettingsSheet
        visible={settingsOpen}
        settings={settings}
        live={live}
        onChange={changeSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const GLASS = "rgba(255,255,255,0.16)";

/** Sign-in and feature-flag checks that used to come from the shared Detail frame. */
function Gate({ children }: React.PropsWithChildren) {
  const { user, ready } = useSession();
  const path = usePathname();
  const feature = featureForPath(path);
  const flags = useFeatureFlags();
  if (!ready || (!!feature && flags.loading))
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color="white" />
      </View>
    );
  if (!user || (feature && !flags.allowed(feature)))
    return (
      <View style={{ flex: 1, padding: 20, justifyContent: "center", gap: 16 }}>
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 17,
            lineHeight: 24,
            color: "white",
            textAlign: "center",
          }}
        >
          {user
            ? "Nội dung này chưa được mở cho tài khoản của bạn."
            : "Đăng nhập để trò chuyện bằng giọng nói cùng trợ lý."}
        </Text>
        {!user && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/login")}
            style={{
              minHeight: 52,
              borderRadius: 26,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.yellow,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 16,
                color: colors.navy,
              }}
            >
              Đăng nhập
            </Text>
          </Pressable>
        )}
      </View>
    );
  return <>{children}</>;
}

function Round({
  children,
  label,
  size,
  tone,
  onPress,
  disabled,
}: React.PropsWithChildren<{
  label: string;
  size: number;
  tone: "glass" | "white" | "red";
  onPress: () => void;
  disabled?: boolean;
}>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor:
          tone === "red" ? "#E5484D" : tone === "white" ? "white" : GLASS,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {children}
    </Pressable>
  );
}

function Control({
  label,
  children,
}: React.PropsWithChildren<{ label: string }>) {
  return (
    <View style={{ width: 96, alignItems: "center", gap: 8 }}>
      {children}
      <Text
        numberOfLines={1}
        style={{ fontFamily: fonts.medium, fontSize: 13, color: "#DDE5F2" }}
      >
        {label}
      </Text>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View
      style={{ flex: 1, padding: 16, borderRadius: 18, backgroundColor: GLASS }}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: 32, color: "white" }}>
        {value}
      </Text>
      <Text
        style={{ fontFamily: fonts.regular, fontSize: 14, color: "#DDE5F2" }}
      >
        {label}
      </Text>
    </View>
  );
}

function Panel({
  title,
  tone,
  children,
}: React.PropsWithChildren<{ title?: string; tone?: "yellow" }>) {
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        borderRadius: 20,
        backgroundColor: tone === "yellow" ? colors.softYellow : "white",
      }}
    >
      {!!title && (
        <Text
          accessibilityRole="header"
          style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.navy }}
        >
          {title}
        </Text>
      )}
      {children}
    </View>
  );
}

const Body = ({ children }: React.PropsWithChildren) => (
  <Text
    style={{
      fontFamily: fonts.regular,
      fontSize: 16,
      lineHeight: 22,
      color: colors.navy,
    }}
  >
    {children}
  </Text>
);
const Note = ({ children }: React.PropsWithChildren) => (
  <Text
    style={{
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.textSecondary,
    }}
  >
    {children}
  </Text>
);
