import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import {
  ChevronLeft,
  Reply,
  SendHorizontal,
  Trash2,
  X,
} from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PressableScale as Pressable } from "../components/motion";
import {
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { json } from "../components/detail";
import { Notice } from "../components/auth";
import { StateBlock } from "../components/sheet-ui";
import { tint } from "../components/dash";
import { API_URL, api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";

type Reaction = { emoji: string; count: number; userReacted: boolean };
type Message = {
  id: string;
  userId: string;
  userName: string;
  content: string;
  createdAt: string;
  replyTo?: { id?: string; userName: string; content: string } | null;
  reactions?: Reaction[];
};
type Messages = { data: Message[] };
type SocketEvent =
  | { type: "new_message"; data: Message }
  | { type: "reaction_update"; messageId: string; reactions: Reaction[] }
  | { type: "delete_message"; messageId: string };

/** Same quick reactions as the web chat. */
const EMOJIS = ["👍", "❤️", "🔥", "👏", "💡", "😂"] as const;
const socketUrl = () =>
  `${API_URL.replace(/^http/i, "ws").replace(/\/$/, "")}/community-chat/ws`;

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

/** Server reactions are counted for whoever reacted; keep this learner's own marks. */
const mergeReactions = (previous: Reaction[] = [], next: Reaction[]) =>
  next.map((r) => ({
    ...r,
    userReacted:
      previous.find((p) => p.emoji === r.emoji)?.userReacted ?? false,
  }));

const toggleLocal = (list: Reaction[] = [], emoji: string): Reaction[] => {
  const existing = list.find((r) => r.emoji === emoji);
  if (!existing) return [...list, { emoji, count: 1, userReacted: true }];
  const count = existing.count + (existing.userReacted ? -1 : 1);
  return count <= 0
    ? list.filter((r) => r.emoji !== emoji)
    : list.map((r) =>
        r.emoji === emoji ? { ...r, count, userReacted: !r.userReacted } : r,
      );
};

function applyEvent(client: QueryClient, key: unknown[], event: SocketEvent) {
  client.setQueryData<Messages>(key, (old) => {
    if (!old) return old;
    if (event.type === "new_message")
      return old.data.some((m) => m.id === event.data.id)
        ? old
        : { data: [...old.data, event.data] };
    if (event.type === "delete_message")
      return { data: old.data.filter((m) => m.id !== event.messageId) };
    return {
      data: old.data.map((m) =>
        m.id === event.messageId
          ? { ...m, reactions: mergeReactions(m.reactions, event.reactions) }
          : m,
      ),
    };
  });
}

/** Live updates from `/community-chat/ws`; reconnects after 3 s (5 s if it cannot start). */
function useCommunitySocket(
  enabled: boolean,
  onEvent: (e: SocketEvent) => void,
  onOpen: () => void,
) {
  const [connected, setConnected] = useState(false);
  const [active, setActive] = useState(AppState.currentState !== "background");
  const handlers = useRef({ onEvent, onOpen });
  useEffect(() => {
    handlers.current = { onEvent, onOpen };
  });
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) =>
      setActive(s !== "background"),
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!enabled || !active) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      if (stopped) return;
      try {
        const ws = new WebSocket(socketUrl());
        socket = ws;
        ws.onopen = () => {
          setConnected(true);
          handlers.current.onOpen();
        };
        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as SocketEvent;
            if (payload && typeof payload.type === "string")
              handlers.current.onEvent(payload);
          } catch {
            /* Ignore malformed frames. */
          }
        };
        ws.onclose = () => {
          setConnected(false);
          socket = null;
          if (!stopped) timer = setTimeout(connect, 3000);
        };
        ws.onerror = () => {
          try {
            ws.close();
          } catch {
            /* already closed */
          }
        };
      } catch {
        setConnected(false);
        timer = setTimeout(connect, 5000);
      }
    };
    connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
      setConnected(false);
    };
  }, [enabled, active]);
  return enabled && active && connected;
}

const AVATAR_TINTS = [
  tint.blue,
  tint.yellowSoft,
  tint.green,
  "#F3E8FF",
  "#FFE8E3",
];
const avatarTint = (name: string) =>
  AVATAR_TINTS[
    [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TINTS.length
  ];
const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();
const dayKey = (iso: string) => new Date(iso).toDateString();
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Hôm nay";
  if (d.toDateString() === yesterday.toDateString()) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
};
/** Messages from one person within 5 minutes read as a single group. */
const sameGroup = (a: Message | undefined, b: Message | undefined) =>
  !!a &&
  !!b &&
  a.userId === b.userId &&
  dayKey(a.createdAt) === dayKey(b.createdAt) &&
  Math.abs(+new Date(b.createdAt) - +new Date(a.createdAt)) < 5 * 60_000;

function Avatar({ name }: { name: string }) {
  return (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: avatarTint(name),
      }}
    >
      <Text
        style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.navy }}
      >
        {initial(name)}
      </Text>
    </View>
  );
}

/** Community chat: pinned header, grouped bubbles with avatars, docked composer. */
export default function Community() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Message | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const key = ["community", user?.id];
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = ["community", user?.id];
  }, [user?.id]);
  const live = useCommunitySocket(
    !!user,
    (event) => applyEvent(queryClient, keyRef.current, event),
    // Catch up on anything missed while disconnected.
    () => void queryClient.invalidateQueries({ queryKey: keyRef.current }),
  );
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<Messages>("/community-chat/messages?limit=50"),
    enabled: !!user,
    // Polling only while the live connection is down.
    refetchInterval: live ? false : 5000,
  });
  const send = useMutation({
    mutationFn: () =>
      api<{ data: Message }>(
        "/community-chat/messages",
        json("POST", { content: text.trim(), reply_to_id: reply?.id || null }),
      ),
    onSuccess: (res) => {
      setText("");
      setReply(null);
      if (res?.data)
        applyEvent(queryClient, key, { type: "new_message", data: res.data });
    },
  });
  const react = useMutation({
    mutationFn: ({ id, emoji }: { id: string; emoji: string }) =>
      api<{ data: Reaction[] }>(
        `/community-chat/messages/${encodeURIComponent(id)}/react`,
        json("POST", { emoji }),
      ),
    onMutate: ({ id, emoji }) => {
      const previous = queryClient.getQueryData<Messages>(key);
      queryClient.setQueryData<Messages>(key, (old) =>
        old
          ? {
              data: old.data.map((m) =>
                m.id === id
                  ? { ...m, reactions: toggleLocal(m.reactions, emoji) }
                  : m,
              ),
            }
          : old,
      );
      return { previous };
    },
    onSuccess: (res, { id }) =>
      queryClient.setQueryData<Messages>(key, (old) =>
        old && res?.data
          ? {
              data: old.data.map((m) =>
                m.id === id ? { ...m, reactions: res.data } : m,
              ),
            }
          : old,
      ),
    onError: (e, _v, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      Alert.alert("Chưa cập nhật được tin nhắn", errorMessage(e));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`/community-chat/messages/${encodeURIComponent(id)}`, json("DELETE")),
    onSuccess: (_r, id) =>
      applyEvent(queryClient, key, { type: "delete_message", messageId: id }),
    onError: (e) => Alert.alert("Chưa xóa được tin nhắn", errorMessage(e)),
  });
  // The server already sends oldest → newest: the newest message stays at the bottom.
  const messages = q.data?.data ?? [];
  const toggle = useCallback(
    (id: string, emoji: string) => {
      setOpen(null);
      react.mutate({ id, emoji });
    },
    [react],
  );

  const insets = useSafeAreaInsets();
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (lastId)
      setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 60);
  }, [lastId]);
  const canSend = !send.isPending && !!text.trim();
  const status = q.isError
    ? "Mất kết nối"
    : live
      ? "Đang trực tuyến"
      : "Trao đổi cùng bạn học";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingBottom: 14,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          experimental_backgroundImage: `linear-gradient(to right, ${colors.hero}, ${tint.heroEnd})`,
          backgroundColor: colors.hero,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace("/(tabs)" as never)
          }
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(255,255,255,0.16)",
          }}
        >
          <ChevronLeft color="white" size={24} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.bold,
              fontSize: 20,
              lineHeight: 26,
              color: "white",
            }}
          >
            Cộng đồng
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: q.isError
                  ? colors.red
                  : live
                    ? "#34D399"
                    : "#94A3B8",
              }}
            />
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 13,
                color: "#DDE5F2",
              }}
            >
              {status}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        ref={scroller}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ padding: 12, paddingBottom: 16, flexGrow: 1 }}
        onContentSizeChange={() =>
          scroller.current?.scrollToEnd({ animated: false })
        }
      >
        {!user && (
          <StateBlock
            kind="empty"
            message="Đăng nhập để trò chuyện cùng cộng đồng."
          />
        )}
        {q.isPending && !!user && <StateBlock kind="loading" />}
        {q.isError && (
          <StateBlock
            kind="offline"
            message={errorMessage(q.error)}
            onRetry={() => q.refetch()}
          />
        )}
        {q.isSuccess && messages.length === 0 && (
          <StateBlock
            kind="empty"
            message="Bắt đầu một lời chào với bạn học nhé."
          />
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const mine = m.userId === user?.id;
          const first = !sameGroup(prev, m);
          const last = !sameGroup(m, next);
          const newDay =
            !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          const reactions = (m.reactions ?? []).filter((r) => r.count > 0);
          return (
            <View key={m.id}>
              {newDay && (
                <Text
                  style={{
                    alignSelf: "center",
                    marginVertical: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 4,
                    borderRadius: 12,
                    overflow: "hidden",
                    backgroundColor: tint.track,
                    fontFamily: fonts.medium,
                    fontSize: 12,
                    color: colors.textSecondary,
                  }}
                >
                  {dayLabel(m.createdAt)}
                </Text>
              )}
              <View
                style={{
                  marginTop: first && !newDay ? 14 : 3,
                  flexDirection: mine ? "row-reverse" : "row",
                  alignItems: "flex-end",
                  gap: 8,
                }}
              >
                {!mine && (
                  <View style={{ width: 32 }}>
                    {last && <Avatar name={m.userName} />}
                  </View>
                )}
                <View
                  style={{
                    maxWidth: "80%",
                    alignItems: mine ? "flex-end" : "flex-start",
                  }}
                >
                  {!mine && first && (
                    <Text style={[st.meta, { marginLeft: 4, marginBottom: 3 }]}>
                      {m.userName}
                    </Text>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint="Chạm để thả cảm xúc, trả lời hoặc xóa"
                    onPress={() => setOpen(open === m.id ? null : m.id)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      gap: 6,
                      borderRadius: 20,
                      borderCurve: "continuous",
                      borderBottomRightRadius: mine && last ? 6 : 20,
                      borderBottomLeftRadius: !mine && last ? 6 : 20,
                      backgroundColor: mine ? colors.navy : "white",
                      borderWidth: mine ? 0 : 1,
                      borderColor: colors.line,
                    }}
                  >
                    {m.replyTo && (
                      <View
                        style={{
                          paddingLeft: 8,
                          borderLeftWidth: 3,
                          borderLeftColor: colors.yellow,
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: fonts.medium,
                            fontSize: 12,
                            color: mine ? "#DDE5F2" : colors.textSecondary,
                          }}
                        >
                          {m.replyTo.userName}
                        </Text>
                        <Text
                          numberOfLines={2}
                          style={{
                            fontFamily: fonts.regular,
                            fontSize: 13,
                            color: mine ? "#DDE5F2" : colors.textSecondary,
                          }}
                        >
                          {m.replyTo.content}
                        </Text>
                      </View>
                    )}
                    <Text style={[st.body, mine && { color: "white" }]}>
                      {m.content}
                    </Text>
                  </Pressable>
                  {reactions.length > 0 && (
                    <View style={[st.pills, { marginTop: -8, paddingTop: 0 }]}>
                      {reactions.map((r) => (
                        <Pressable
                          key={r.emoji}
                          accessibilityRole="button"
                          accessibilityLabel={`${r.emoji} ${r.count}${r.userReacted ? ", bạn đã thả" : ""}`}
                          accessibilityState={{ selected: r.userReacted }}
                          disabled={!user}
                          hitSlop={8}
                          onPress={() => toggle(m.id, r.emoji)}
                          style={[
                            st.pill,
                            r.userReacted && {
                              backgroundColor: tint.yellowSoft,
                              borderColor: colors.yellow,
                            },
                          ]}
                        >
                          <Text style={st.pillText}>
                            {r.emoji} {r.count}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {last && (
                    <Text
                      style={[
                        st.meta,
                        { marginTop: 3, marginHorizontal: 4, fontSize: 12 },
                      ]}
                    >
                      {time(m.createdAt)}
                    </Text>
                  )}
                  {open === m.id && !!user && (
                    <View style={st.tray}>
                      {EMOJIS.map((emoji) => (
                        <Pressable
                          key={emoji}
                          accessibilityRole="button"
                          accessibilityLabel={`Thả ${emoji}`}
                          onPress={() => toggle(m.id, emoji)}
                          style={st.emoji}
                        >
                          <Text style={{ fontSize: 22 }}>{emoji}</Text>
                        </Pressable>
                      ))}
                      <View style={st.divider} />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Trả lời"
                        onPress={() => {
                          setReply(m);
                          setOpen(null);
                        }}
                        style={st.emoji}
                      >
                        <Reply color={colors.navy} size={20} />
                      </Pressable>
                      {mine && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Xóa"
                          onPress={() =>
                            Alert.alert("Xóa tin nhắn?", m.content, [
                              { text: "Giữ lại", style: "cancel" },
                              {
                                text: "Xóa",
                                style: "destructive",
                                onPress: () => remove.mutate(m.id),
                              },
                            ])
                          }
                          style={st.emoji}
                        >
                          <Trash2 color={colors.red} size={20} />
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              </View>
            </View>
          );
        })}
      </ScrollView>

      {!!user && (
        <View
          style={{
            paddingHorizontal: 12,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 8),
            gap: 8,
            backgroundColor: "white",
            borderTopWidth: 1,
            borderTopColor: colors.line,
          }}
        >
          {reply && (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingLeft: 12,
                borderRadius: 14,
                backgroundColor: tint.blue,
              }}
            >
              <View
                style={{
                  flex: 1,
                  borderLeftWidth: 3,
                  borderLeftColor: colors.yellow,
                  paddingLeft: 8,
                  paddingVertical: 6,
                }}
              >
                <Text
                  style={[
                    st.meta,
                    { fontFamily: fonts.medium, color: colors.navy },
                  ]}
                >
                  Trả lời {reply.userName}
                </Text>
                <Text numberOfLines={1} style={st.meta}>
                  {reply.content}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hủy trả lời"
                onPress={() => setReply(null)}
                style={{
                  width: 44,
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X color={colors.navy} size={20} />
              </Pressable>
            </View>
          )}
          {send.error && (
            <Notice tone="error">{errorMessage(send.error)}</Notice>
          )}
          <View
            style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}
          >
            <TextInput
              accessibilityLabel="Nhập tin nhắn"
              value={text}
              onChangeText={setText}
              placeholder="Nhập tin nhắn"
              placeholderTextColor={colors.textSecondary}
              multiline
              maxLength={1000}
              style={st.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi"
              disabled={!canSend}
              onPress={() => send.mutate()}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: colors.navy,
                alignItems: "center",
                justifyContent: "center",
                opacity: canSend ? 1 : 0.4,
              }}
            >
              <SendHorizontal color="white" size={20} />
            </Pressable>
          </View>
          {text.length > 800 && (
            <Text style={[st.meta, { textAlign: "right" }]}>
              {text.length}/1000 ký tự
            </Text>
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const st = {
  meta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.navy,
  },
  pills: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 4,
    paddingTop: 6,
  },
  pill: {
    minHeight: 28,
    paddingHorizontal: 8,
    justifyContent: "center" as const,
    alignItems: "center" as const,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "white",
  },
  pillText: { fontFamily: fonts.medium, fontSize: 13, color: colors.navy },
  tray: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    flexWrap: "wrap" as const,
    marginTop: 6,
    padding: 4,
    borderRadius: 26,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: colors.line,
  },
  divider: {
    width: 1,
    height: 24,
    marginHorizontal: 4,
    backgroundColor: colors.line,
  },
  emoji: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: 22,
    backgroundColor: tint.card,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.navy,
  },
};
