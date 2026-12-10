import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Text,
  TextInput,
  View,
} from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import {
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { json } from "../components/detail";
import { Notice } from "../components/auth";
import { PageScreen, StateBlock } from "../components/sheet-ui";
import { tint } from "../components/dash";
import { API_URL, api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts, radius } from "../core/theme";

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

/** Figma O-21..O-24: community chat with own/other bubbles and a composer. */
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

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: "white" }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <PageScreen
        title="Cộng đồng"
        subtitle={
          q.isError
            ? "Mất kết nối"
            : live
              ? "Đang trò chuyện trực tiếp"
              : "Trao đổi cùng bạn học"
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
        <View style={{ gap: 16 }}>
          {messages.map((m) => {
            const mine = m.userId === user?.id;
            const reactions = (m.reactions ?? []).filter((r) => r.count > 0);
            return (
              <View
                key={m.id}
                style={{ alignItems: mine ? "flex-end" : "flex-start" }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Chạm để thả cảm xúc, trả lời hoặc xóa"
                  onPress={() => setOpen(open === m.id ? null : m.id)}
                  style={{
                    maxWidth: "88%",
                    padding: 16,
                    gap: 8,
                    borderRadius: 20,
                    borderCurve: "continuous",
                    backgroundColor: mine ? tint.blue : tint.card,
                  }}
                >
                  <Text style={st.meta}>{mine ? "Bạn" : m.userName}</Text>
                  {m.replyTo && (
                    <Text numberOfLines={2} style={st.meta}>
                      ↩ {m.replyTo.userName}: {m.replyTo.content}
                    </Text>
                  )}
                  <Text style={st.body}>{m.content}</Text>
                  <Text style={st.meta}>{time(m.createdAt)}</Text>
                </Pressable>
                {reactions.length > 0 && (
                  <View style={st.pills}>
                    {reactions.map((r) => (
                      <Pressable
                        key={r.emoji}
                        accessibilityRole="button"
                        accessibilityLabel={`${r.emoji} ${r.count}${r.userReacted ? ", bạn đã thả" : ""}`}
                        accessibilityState={{ selected: r.userReacted }}
                        disabled={!user}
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
                {open === m.id && !!user && (
                  <View style={{ gap: 6, paddingTop: 6 }}>
                    <View style={st.pills}>
                      {EMOJIS.map((emoji) => (
                        <Pressable
                          key={emoji}
                          accessibilityRole="button"
                          accessibilityLabel={`Thả ${emoji}`}
                          onPress={() => toggle(m.id, emoji)}
                          style={st.emoji}
                        >
                          <Text style={{ fontSize: 20 }}>{emoji}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={{ flexDirection: "row", gap: 16 }}>
                      <Link
                        label="Trả lời"
                        onPress={() => {
                          setReply(m);
                          setOpen(null);
                        }}
                      />
                      {mine && (
                        <Link
                          label="Xóa"
                          danger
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
                        />
                      )}
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {!!user && (
          <View style={{ gap: 8 }}>
            {reply && (
              <Pressable
                onPress={() => setReply(null)}
                accessibilityRole="button"
                style={{
                  minHeight: 44,
                  justifyContent: "center",
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: tint.blue,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={[st.meta, { color: colors.navy }]}
                >
                  Đang trả lời {reply.userName}: {reply.content} · Chạm để hủy
                </Text>
              </Pressable>
            )}
            {send.error && (
              <Notice tone="error">{errorMessage(send.error)}</Notice>
            )}
            <View
              style={{ flexDirection: "row", gap: 12, alignItems: "flex-end" }}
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
                disabled={send.isPending || !text.trim()}
                onPress={() => send.mutate()}
                style={{
                  height: 52,
                  paddingHorizontal: 22,
                  borderRadius: radius.lg,
                  backgroundColor: colors.navy,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: send.isPending || !text.trim() ? 0.45 : 1,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.medium,
                    fontSize: 17,
                    color: "white",
                  }}
                >
                  Gửi
                </Text>
              </Pressable>
            </View>
            <Text style={st.meta}>{text.length}/1000 ký tự</Text>
          </View>
        )}
      </PageScreen>
    </KeyboardAvoidingView>
  );
}

function Link({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 6 }}
    >
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 15,
          color: danger ? colors.red : colors.navy,
        }}
      >
        {label}
      </Text>
    </Pressable>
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
    fontSize: 17,
    lineHeight: 24,
    color: colors.navy,
  },
  pills: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    paddingTop: 6,
  },
  pill: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 10,
    justifyContent: "center" as const,
    alignItems: "center" as const,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "white",
  },
  pillText: { fontFamily: fonts.medium, fontSize: 14, color: colors.navy },
  emoji: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: tint.card,
  },
  input: {
    flex: 1,
    minHeight: 52,
    maxHeight: 120,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: tint.card,
    fontFamily: fonts.regular,
    fontSize: 17,
    color: colors.navy,
  },
};
