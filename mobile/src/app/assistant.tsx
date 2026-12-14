import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import {
  ArrowUp,
  AudioLines,
  Check,
  History,
  MessageCirclePlus,
  Pencil,
  Square,
  Trash2,
  X,
} from "lucide-react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SpeechInput } from "../components/speech-input";
import { RichText } from "../components/rich-text";
import { LoadState, Field } from "../components/detail";
import { BoneyardSkeleton, Card, Copy, Title, Button } from "../components/ui";
import { PressableScale as Pressable } from "../components/motion";
import {
  assistantService as service,
  appendTranscript,
  friendlyChatError,
  MAX_MESSAGE,
  type AssistantPlan,
  type ChatEvent,
} from "../services/assistant";
import { activityLabel } from "../services/schedule";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
import { useFeatureFlags } from "../core/features";
import { colors, fonts } from "../core/theme";

type PlanState = "open" | "saved" | "dismissed";
interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  planning?: boolean;
  error?: string;
  plan?: AssistantPlan;
}

let counter = 0;
const uid = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;
const isAbort = (e: unknown) => (e as { name?: string })?.name === "AbortError";

function Checkbox({
  checked,
  label,
  onPress,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
}) {
  const Icon = checked ? Check : Square;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 44,
      }}
    >
      <Icon color={colors.navy} size={20} />
      <Copy>{label}</Copy>
    </Pressable>
  );
}

function PlanCard({ plan }: { plan: AssistantPlan }) {
  const [rows, setRows] = useState(() =>
    plan.sessions.map((session, key) => ({ key, session })),
  );
  const [replaceActive, setReplaceActive] = useState(true);
  const [state, setState] = useState<PlanState>("open");
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      service.savePlan(
        { ...plan, sessions: rows.map((r) => r.session) },
        replaceActive,
      ),
    onSuccess: () => {
      setState("saved");
      void client.invalidateQueries({ queryKey: ["schedule"] });
    },
  });
  if (state === "dismissed")
    return <Copy muted>Bạn đã bỏ qua kế hoạch “{plan.title}”.</Copy>;
  if (state === "saved")
    return (
      <Card color={colors.blue} style={{ gap: 12 }}>
        <Copy>
          Đã thêm {save.data?.sessions ?? rows.length} buổi học vào thời khóa
          biểu của bạn.
        </Copy>
        {save.data?.warnings?.map((w, i) => (
          <Copy key={i} small muted>
            • {w}
          </Copy>
        ))}
        <Button
          title="Mở thời khóa biểu"
          onPress={() => router.push("/schedule")}
        />
      </Card>
    );
  const sorted = [...rows].sort((a, b) =>
    (a.session.date + a.session.startTime).localeCompare(
      b.session.date + b.session.startTime,
    ),
  );
  return (
    <Card style={{ gap: 12 }}>
      <Copy small muted>
        Kế hoạch đề xuất
      </Copy>
      <Title small>{plan.title}</Title>
      {!!plan.summary && <Copy>{plan.summary}</Copy>}
      <Copy muted>
        {plan.weeks} tuần · {plan.startDate} → {plan.endDate} · {rows.length}{" "}
        buổi học
      </Copy>
      {plan.warnings?.map((w, i) => (
        <Copy key={i} small muted>
          • {w}
        </Copy>
      ))}
      {sorted.length === 0 ? (
        <Copy muted>Bạn đã bỏ hết các buổi học trong kế hoạch này.</Copy>
      ) : (
        sorted.map(({ key, session: s }) => (
          <View
            key={key}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderTopWidth: 1,
              borderColor: colors.line,
              paddingTop: 8,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Copy small muted>
                {s.date} · {s.startTime.slice(0, 5)} · {s.minutes} phút ·{" "}
                {activityLabel(s.activity)}
              </Copy>
              <Copy>{s.title}</Copy>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bỏ buổi ${s.title}`}
              disabled={save.isPending}
              onPress={() => setRows((r) => r.filter((x) => x.key !== key))}
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X color={colors.muted} size={18} />
            </Pressable>
          </View>
        ))
      )}
      <Checkbox
        checked={replaceActive}
        label="Thay thế kế hoạch đang dùng"
        onPress={() => setReplaceActive(!replaceActive)}
      />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <Button
        title={save.isPending ? "Đang thêm…" : "Thêm vào thời khóa biểu"}
        disabled={save.isPending || rows.length === 0}
        onPress={() => save.mutate()}
      />
      <Button
        title="Bỏ qua"
        secondary
        disabled={save.isPending}
        onPress={() => setState("dismissed")}
      />
    </Card>
  );
}

function IconButton({
  icon: Icon,
  label,
  onPress,
  disabled = false,
  active = false,
}: {
  icon: typeof X;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: active ? colors.navy : "transparent",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Icon color={active ? "white" : colors.navy} size={21} />
    </Pressable>
  );
}

function ConversationList({
  activeId,
  onOpen,
  onDeleted,
}: {
  activeId: string | null;
  onOpen: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { user } = useSession();
  const client = useQueryClient();
  const [renaming, setRenaming] = useState<{ id: string; title: string }>();
  const q = useQuery({
    queryKey: ["assistant-conversations", user?.id],
    queryFn: () => service.list(),
    enabled: !!user,
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; title: string }) =>
      service.rename(v.id, v.title),
    onSuccess: () => {
      setRenaming(undefined);
      void client.invalidateQueries({ queryKey: ["assistant-conversations"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => service.remove(id),
    onSuccess: (_r, id) => {
      onDeleted(id);
      void client.invalidateQueries({ queryKey: ["assistant-conversations"] });
    },
    onError: (e) => Alert.alert("Chưa xóa được", errorMessage(e)),
  });
  return (
    <LoadState
      query={q}
      empty={!q.data?.length}
      emptyText="Bạn chưa có cuộc trò chuyện nào."
    >
      {q.data?.map((c) =>
        renaming?.id === c.id ? (
          <Card key={c.id} style={{ gap: 10 }}>
            <Field
              compact
              label="Tên cuộc trò chuyện"
              value={renaming.title}
              maxLength={100}
              autoFocus
              onChangeText={(title) => setRenaming({ id: c.id, title })}
            />
            {rename.error && <Copy>{errorMessage(rename.error)}</Copy>}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Hủy"
                  secondary
                  onPress={() => setRenaming(undefined)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title={rename.isPending ? "Đang lưu…" : "Lưu tên"}
                  disabled={rename.isPending || !renaming.title.trim()}
                  onPress={() =>
                    rename.mutate({ id: c.id, title: renaming.title.trim() })
                  }
                />
              </View>
            </View>
          </Card>
        ) : (
          <View
            key={c.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              borderRadius: 16,
              backgroundColor: c.id === activeId ? colors.blue : colors.canvas,
              paddingLeft: 14,
              paddingRight: 4,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Mở lại cuộc trò chuyện ${c.title}`}
              onPress={() => onOpen(c.id)}
              style={{
                flex: 1,
                minHeight: 60,
                justifyContent: "center",
                gap: 2,
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: fonts.medium,
                  fontSize: 15,
                  color: colors.navy,
                }}
              >
                {c.title}
              </Text>
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 12,
                  color: colors.textSecondary,
                }}
              >
                {c.turns} lượt ·{" "}
                {new Date(c.updatedAt).toLocaleDateString("vi-VN")}
              </Text>
            </Pressable>
            <IconButton
              icon={Pencil}
              label={`Đổi tên ${c.title}`}
              onPress={() => setRenaming({ id: c.id, title: c.title })}
            />
            <IconButton
              icon={Trash2}
              label={`Xóa ${c.title}`}
              disabled={remove.isPending}
              onPress={() =>
                Alert.alert("Xóa cuộc trò chuyện?", c.title, [
                  { text: "Giữ lại", style: "cancel" },
                  {
                    text: "Xóa",
                    style: "destructive",
                    onPress: () => remove.mutate(c.id),
                  },
                ])
              }
            />
          </View>
        ),
      )}
    </LoadState>
  );
}

function Bubble({ message }: { message: ChatMessage }) {
  const mine = message.role === "user";
  return (
    <View style={{ gap: 10, alignItems: mine ? "flex-end" : "flex-start" }}>
      {(!!message.content || message.streaming || !!message.error) && (
        <View
          style={{
            maxWidth: "86%",
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 18,
            borderBottomRightRadius: mine ? 6 : 18,
            borderBottomLeftRadius: mine ? 18 : 6,
            backgroundColor: mine ? colors.navy : colors.canvas,
            gap: 6,
          }}
        >
          {!mine && !!message.content && <RichText text={message.content} />}
          {(mine || !message.content) &&
            (!!message.content || message.streaming) && (
              <Text
                selectable
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 15,
                  lineHeight: 22,
                  color: mine
                    ? "white"
                    : message.content
                      ? colors.navy
                      : colors.textSecondary,
                }}
              >
                {message.content || "Đang suy nghĩ…"}
              </Text>
            )}
          {message.planning && (
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 12,
                lineHeight: 18,
                color: colors.textSecondary,
              }}
            >
              Đang lập kế hoạch học, việc này có thể mất khoảng một phút…
            </Text>
          )}
          {!!message.error && (
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 14,
                lineHeight: 20,
                color: colors.red,
              }}
            >
              {message.error}
            </Text>
          )}
        </View>
      )}
      {message.plan && (
        <View style={{ alignSelf: "stretch" }}>
          <PlanCard plan={message.plan} />
        </View>
      )}
    </View>
  );
}

const SUGGESTIONS = [
  "Phân biệt “since” và “for” giúp mình",
  "Mẹo làm Part 5 nhanh hơn",
  "Lập lịch học TOEIC 8 tuần cho mình",
];

export default function Assistant() {
  const client = useQueryClient();
  const [id, setId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(false);
  const [opening, setOpening] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const idRef = useRef<string | null>(null);
  const busy = useRef(false);
  const openRequest = useRef(0);
  useEffect(() => () => abort.current?.abort(), []);
  const setConversation = (value: string | null) => {
    idRef.current = value;
    setId(value);
  };
  const patch = (mid: string, f: (m: ChatMessage) => ChatMessage) =>
    setMessages((list) => list.map((m) => (m.id === mid ? f(m) : m)));

  const startNew = () => {
    abort.current?.abort();
    openRequest.current++;
    setConversation(null);
    setMessages([]);
    setError("");
    setOpening(false);
    setHistory(false);
  };

  const open = async (conversation: string) => {
    abort.current?.abort();
    const req = ++openRequest.current;
    setHistory(false);
    setConversation(conversation);
    setMessages([]);
    setError("");
    setOpening(true);
    try {
      const detail = await service.get(conversation);
      if (req !== openRequest.current) return;
      setMessages(
        detail.messages.map((m) => ({
          id: uid(),
          role: m.role,
          content: m.content,
        })),
      );
    } catch {
      if (req === openRequest.current)
        setError("Chưa mở được cuộc trò chuyện này.");
    } finally {
      if (req === openRequest.current) setOpening(false);
    }
  };

  const send = () => sendText(draft);
  const sendText = async (raw: string) => {
    const text = raw.trim().slice(0, MAX_MESSAGE);
    if (!text || busy.current) return;
    busy.current = true;
    setStreaming(true);
    setError("");
    const userId = uid();
    const reply = uid();
    setMessages((list) => [
      ...list,
      { id: userId, role: "user", content: text },
      { id: reply, role: "assistant", content: "", streaming: true },
    ]);
    setDraft("");
    const controller = new AbortController();
    abort.current = controller;
    let received = false;
    const onEvent = (e: ChatEvent) => {
      if (e.type === "meta") setConversation(e.conversationId);
      else if (e.type === "delta") {
        received = true;
        patch(reply, (m) => ({ ...m, content: m.content + e.text }));
      } else if (e.type === "status" && e.stage === "planning")
        patch(reply, (m) => ({ ...m, planning: true }));
      else if (e.type === "plan") {
        received = true;
        patch(reply, (m) => ({ ...m, planning: false, plan: e.plan }));
      } else if (e.type === "error") {
        received = true;
        patch(reply, (m) => ({
          ...m,
          planning: false,
          error: e.message || "Trợ lý chưa trả lời được, hãy thử lại.",
        }));
      }
    };
    try {
      await service.streamChat({
        conversationId: idRef.current,
        message: text,
        signal: controller.signal,
        onEvent,
      });
    } catch (e) {
      if (!isAbort(e) && !controller.signal.aborted) {
        const message = friendlyChatError(e);
        if (received)
          patch(reply, (m) => ({ ...m, planning: false, error: message }));
        else {
          // Nothing came back: take the question back into the box so it can be sent again.
          setMessages((list) => list.filter((m) => m.id !== userId));
          setDraft((current) => current || text);
          setError(message);
        }
      }
    } finally {
      if (abort.current === controller) abort.current = null;
      busy.current = false;
      setStreaming(false);
      setMessages((list) =>
        list
          .map((m) =>
            m.id === reply ? { ...m, streaming: false, planning: false } : m,
          )
          .filter(
            (m) => !(m.id === reply && !m.content && !m.error && !m.plan),
          ),
      );
      void client.invalidateQueries({ queryKey: ["assistant-conversations"] });
    }
  };

  const nearLimit = draft.length >= MAX_MESSAGE - 300;
  const flags = useFeatureFlags();
  const { user } = useSession();
  const scroller = useRef<React.ElementRef<typeof ScrollView>>(null);
  const canSend = !!draft.trim() && !opening;
  const ask = (text: string) => {
    setDraft(text);
    // Send on the next tick so the draft state is the suggestion.
    setTimeout(() => void sendText(text), 0);
  };
  const header = (
    <View
      collapsable={false}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderColor: colors.line,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: colors.yellow,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <MessageCirclePlus color={colors.navy} size={20} />
      </View>
      <View style={{ flex: 1 }}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.navy }}
        >
          {history ? "Cuộc trò chuyện trước" : "Trợ lý tiếng Anh"}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.regular,
            fontSize: 12,
            color: colors.textSecondary,
          }}
        >
          Hỏi ngữ pháp, chữa câu sai, lập lịch học
        </Text>
      </View>
      <IconButton
        icon={History}
        label={history ? "Quay lại trò chuyện" : "Cuộc trò chuyện trước"}
        active={history}
        disabled={streaming}
        onPress={() => setHistory(!history)}
      />
      <IconButton
        icon={MessageCirclePlus}
        label="Cuộc trò chuyện mới"
        disabled={streaming}
        onPress={startNew}
      />
      <IconButton icon={X} label="Đóng trợ lý" onPress={() => router.back()} />
    </View>
  );
  const body = !user ? (
    <View style={{ padding: 20, gap: 14 }}>
      <Title small>Học tiếp cùng tài khoản của bạn</Title>
      <Copy muted>Đăng nhập để trò chuyện với trợ lý tiếng Anh.</Copy>
      <Button title="Đăng nhập" onPress={() => router.push("/login")} />
    </View>
  ) : flags.loading ? (
    <View style={{ padding: 20 }}>
      <BoneyardSkeleton />
    </View>
  ) : !flags.allowed("ai_voice") ? (
    <View style={{ padding: 20 }}>
      <Copy muted>Nội dung này chưa được mở cho tài khoản của bạn.</Copy>
    </View>
  ) : history ? (
    <ScrollView
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 8 }}
    >
      <ConversationList
        activeId={id}
        onOpen={(c) => void open(c)}
        onDeleted={(c) => {
          if (c === idRef.current) startNew();
        }}
      />
    </ScrollView>
  ) : (
    <ScrollView
      ref={scroller}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => {
        // Only follow the conversation once there is one; scrolling an empty
        // state while the sheet is still sliding up leaves it offset.
        if (messages.length) scroller.current?.scrollToEnd({ animated: true });
      }}
      contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
    >
      {opening && <Copy muted>Đang mở cuộc trò chuyện…</Copy>}
      {!messages.length && !opening && (
        <View style={{ gap: 14, paddingTop: 8 }}>
          <View style={{ gap: 4 }}>
            <Title small>Bạn đang muốn hiểu điều gì?</Title>
            <Copy muted>
              Hỏi ngữ pháp, giải thích câu sai hoặc cùng lập lịch học phù hợp.
            </Copy>
          </View>
          <View style={{ gap: 8 }}>
            {SUGGESTIONS.map((q) => (
              <Pressable
                key={q}
                accessibilityRole="button"
                accessibilityLabel={q}
                disabled={streaming}
                onPress={() => ask(q)}
                style={{
                  minHeight: 48,
                  justifyContent: "center",
                  paddingHorizontal: 16,
                  borderRadius: 16,
                  backgroundColor: colors.blue,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.medium,
                    fontSize: 14,
                    color: colors.navy,
                  }}
                >
                  {q}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {messages.map((m) => (
        <Bubble key={m.id} message={m} />
      ))}
    </ScrollView>
  );
  const composer =
    user && !history && !flags.loading && flags.allowed("ai_voice") ? (
      <View
        style={{
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 12,
          gap: 6,
          borderTopWidth: 1,
          borderColor: colors.line,
          backgroundColor: "white",
        }}
      >
        {!!error && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 13,
              lineHeight: 18,
              color: colors.red,
              paddingHorizontal: 4,
            }}
          >
            {error}
          </Text>
        )}
        {nearLimit && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 12,
              color: colors.textSecondary,
              paddingHorizontal: 4,
            }}
          >
            {draft.length}/{MAX_MESSAGE} ký tự
          </Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <IconButton
            icon={AudioLines}
            label="Trò chuyện bằng giọng nói"
            disabled={streaming}
            onPress={() =>
              router.push({
                pathname: "/voice-conversation",
                params: { id: id || "" },
              })
            }
          />
          <SpeechInput
            compact
            disabled={streaming}
            onError={setError}
            onText={(text) => setDraft((d) => appendTranscript(d, text))}
          />
          <TextInput
            accessibilityLabel="Lời nhắn của bạn"
            value={draft}
            onChangeText={(v) => setDraft(v.slice(0, MAX_MESSAGE))}
            maxLength={MAX_MESSAGE}
            multiline
            placeholder="Nhắn cho trợ lý…"
            placeholderTextColor={colors.muted}
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              paddingHorizontal: 16,
              paddingTop: 12,
              paddingBottom: 12,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.canvas,
              fontFamily: fonts.regular,
              fontSize: 15,
              color: colors.navy,
              textAlignVertical: "center",
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={streaming ? "Dừng trả lời" : "Gửi lời nhắn"}
            disabled={!streaming && !canSend}
            onPress={() => (streaming ? abort.current?.abort() : void send())}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.navy,
              opacity: !streaming && !canSend ? 0.4 : 1,
            }}
          >
            {streaming ? (
              <Square color="white" size={16} fill="white" />
            ) : (
              <ArrowUp color="white" size={22} />
            )}
          </Pressable>
        </View>
      </View>
    ) : null;
  return (
    <KeyboardAvoidingView
      // Keep these views real: a formSheet that finds a ScrollView among
      // flattened children lays the header out underneath it.
      collapsable={false}
      style={{ flex: 1, backgroundColor: "white" }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {header}
      {body}
      {composer}
    </KeyboardAvoidingView>
  );
}
