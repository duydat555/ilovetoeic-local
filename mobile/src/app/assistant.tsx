import React, { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { Check, Square, X } from "lucide-react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SpeechInput } from "../components/speech-input";
import { Detail, LoadState, Field } from "../components/detail";
import { Card, Copy, Title, Button } from "../components/ui";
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
import { colors } from "../core/theme";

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
      {q.data?.map((c) => (
        <Card
          key={c.id}
          color={c.id === activeId ? colors.blue : colors.canvas}
          style={{ gap: 10 }}
        >
          {renaming?.id === c.id ? (
            <>
              <Field
                label="Tên cuộc trò chuyện"
                value={renaming.title}
                maxLength={100}
                autoFocus
                onChangeText={(title) => setRenaming({ id: c.id, title })}
              />
              {rename.error && <Copy>{errorMessage(rename.error)}</Copy>}
              <Button
                title={rename.isPending ? "Đang lưu…" : "Lưu tên"}
                disabled={rename.isPending || !renaming.title.trim()}
                onPress={() =>
                  rename.mutate({ id: c.id, title: renaming.title.trim() })
                }
              />
              <Button
                title="Hủy"
                secondary
                onPress={() => setRenaming(undefined)}
              />
            </>
          ) : (
            <>
              <Title small>{c.title}</Title>
              <Copy muted small>
                {c.turns} lượt ·{" "}
                {new Date(c.updatedAt).toLocaleDateString("vi-VN")}
              </Copy>
              <Button title="Mở lại" onPress={() => onOpen(c.id)} />
              <Button
                title="Đổi tên"
                secondary
                onPress={() => setRenaming({ id: c.id, title: c.title })}
              />
              <Button
                title="Xóa"
                secondary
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
            </>
          )}
        </Card>
      ))}
    </LoadState>
  );
}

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

  const send = async () => {
    const text = draft.trim().slice(0, MAX_MESSAGE);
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
  return (
    <Detail title="Trợ lý tiếng Anh" auth>
      <Button
        title={history ? "Quay lại trò chuyện" : "Cuộc trò chuyện trước"}
        secondary
        disabled={streaming}
        onPress={() => setHistory(!history)}
      />
      {history ? (
        <ConversationList
          activeId={id}
          onOpen={(c) => void open(c)}
          onDeleted={(c) => {
            if (c === idRef.current) startNew();
          }}
        />
      ) : (
        <>
          {opening && <Copy muted>Đang mở cuộc trò chuyện…</Copy>}
          {!messages.length && !opening && (
            <Card color={colors.blue} style={{ gap: 12 }}>
              <Title small>Bạn đang muốn hiểu điều gì?</Title>
              <Copy muted>
                Hỏi ngữ pháp, giải thích câu sai hoặc cùng lập lịch học phù hợp.
              </Copy>
            </Card>
          )}
          {messages.map((m) => (
            <View key={m.id} style={{ gap: 12 }}>
              <Card
                color={m.role === "user" ? colors.blue : colors.canvas}
                style={{ gap: 8 }}
              >
                <Copy muted small>
                  {m.role === "user" ? "Bạn" : "Trợ lý"}
                </Copy>
                {(!!m.content || m.streaming) && (
                  <Copy>
                    {m.content || (m.streaming ? "Đang suy nghĩ…" : "")}
                  </Copy>
                )}
                {m.planning && (
                  <Copy muted small>
                    Đang lập kế hoạch học, việc này có thể mất khoảng một phút…
                  </Copy>
                )}
                {!!m.error && <Copy>{m.error}</Copy>}
              </Card>
              {m.plan && <PlanCard plan={m.plan} />}
            </View>
          ))}
          <Button
            title="Trò chuyện bằng giọng nói"
            secondary
            disabled={streaming}
            onPress={() =>
              router.push({
                pathname: "/voice-conversation",
                params: { id: id || "" },
              })
            }
          />
          <SpeechInput
            onText={(text) => setDraft((d) => appendTranscript(d, text))}
          />
          <Field
            label="Lời nhắn của bạn"
            value={draft}
            onChangeText={(v) => setDraft(v.slice(0, MAX_MESSAGE))}
            maxLength={MAX_MESSAGE}
            multiline
            placeholder="Giải thích giúp mình cách dùng…"
          />
          {nearLimit && (
            <Copy small muted>
              {draft.length}/{MAX_MESSAGE} ký tự
            </Copy>
          )}
          {!!error && <Copy>{error}</Copy>}
          <Button
            title={streaming ? "Dừng trả lời" : "Gửi lời nhắn"}
            disabled={!streaming && (!draft.trim() || opening)}
            onPress={() => (streaming ? abort.current?.abort() : void send())}
          />
          <Button
            title="Cuộc trò chuyện mới"
            secondary
            disabled={streaming}
            onPress={startNew}
          />
        </>
      )}
    </Detail>
  );
}
