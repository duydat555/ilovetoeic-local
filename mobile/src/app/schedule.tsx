import React, { useState } from "react";
import { Alert, Text, View } from "react-native";
import { router } from "expo-router";
import { Check, Square } from "lucide-react-native";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Detail, LoadState, Field, Chips } from "../components/detail";
import { Button, Card, Copy, Title } from "../components/ui";
import { PressableScale as Pressable } from "../components/motion";
import {
  scheduleService as service,
  ACTIVITY_OPTIONS,
  ACTION_LABELS,
  activityLabel,
  type AdjustPreview,
  type ScheduleSession,
  type SessionInput,
  type SessionSnapshot,
  type SessionStatus,
} from "../services/schedule";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
import { colors, fonts } from "../core/theme";
import { openScreen } from "../features/navigation";

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const PARTS = [1, 2, 3, 4, 5, 6, 7].map((p) => ({
  value: p,
  label: `Part ${p}`,
}));
const LEVELS = [1, 2, 3, 4, 5].map((l) => ({ value: l, label: `Level ${l}` }));

const pad = (n: number) => String(n).padStart(2, "0");
function dateOf(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const parse = (iso: string) => new Date(`${iso}T12:00:00`);
function mondayOf(iso: string) {
  const d = parse(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateOf(d);
}
const thisMonday = () => mondayOf(dateOf(new Date()));
const addDays = (iso: string, days: number) => {
  const d = parse(iso);
  d.setDate(d.getDate() + days);
  return dateOf(d);
};
const dayLabel = (iso: string) => {
  const d = parse(iso);
  return `${WEEKDAYS[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};
const describe = (s: SessionSnapshot) =>
  `${s.title || activityLabel(s.activity)} · ${dayLabel(s.date)}, ${s.startTime.slice(0, 5)} (${s.minutes} phút)`;

const STATUS_TEXT: Record<SessionStatus, string> = {
  done: "Đã hoàn thành",
  skipped: "Đã bỏ qua",
  planned: "Đã lên lịch",
};

function Toggle({
  checked,
  onPress,
  children,
}: React.PropsWithChildren<{ checked: boolean; onPress: () => void }>) {
  const Icon = checked ? Check : Square;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={{
        flexDirection: "row",
        gap: 12,
        minHeight: 44,
        alignItems: "flex-start",
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: checked ? colors.canvas : colors.blue,
        opacity: checked ? 1 : 0.7,
      }}
    >
      <Icon color={colors.navy} size={20} />
      <View style={{ flex: 1, gap: 4 }}>{children}</View>
    </Pressable>
  );
}

function AdjustPanel({
  onClose,
  onApplied,
}: {
  onClose: () => void;
  onApplied: (weekStart: string) => void;
}) {
  const [keep, setKeep] = useState<boolean[]>([]);
  const preview = useQuery({
    queryKey: ["schedule-adjust"],
    queryFn: () => service.adjust(),
    gcTime: 0,
    retry: false,
  });
  const data: AdjustPreview | undefined = preview.data;
  const kept = (i: number) => keep[i] ?? true;
  const chosen = data ? data.changes.filter((_, i) => kept(i)) : [];
  const apply = useMutation({
    mutationFn: () =>
      service.applyAdjust(
        chosen.map((c) => ({
          action: c.action,
          sessionId: c.sessionId,
          after: c.after,
        })),
      ),
    onSuccess: () => onApplied(data?.weekStart ?? ""),
  });
  return (
    <Card style={{ gap: 12 }}>
      <Title small>Trợ lý điều chỉnh lịch</Title>
      {preview.isPending ? (
        <Copy muted>
          Trợ lý đang xem tiến độ tuần trước… Việc này có thể mất khoảng một
          phút.
        </Copy>
      ) : preview.error ? (
        <>
          <Copy>{errorMessage(preview.error)}</Copy>
          <Button
            title="Thử lại"
            secondary
            onPress={() => void preview.refetch()}
          />
        </>
      ) : data ? (
        <>
          {!!data.summary && <Copy>{data.summary}</Copy>}
          {data.changes.length === 0 ? (
            <Copy muted>
              Lịch tuần này đã hợp lý, không cần thay đổi gì thêm.
            </Copy>
          ) : (
            data.changes.map((c, i) => (
              <Toggle
                key={i}
                checked={kept(i)}
                onPress={() =>
                  setKeep(
                    data.changes.map((_, j) => (j === i ? !kept(j) : kept(j))),
                  )
                }
              >
                <Copy small muted>
                  {ACTION_LABELS[c.action] ?? "Thay đổi"}
                </Copy>
                {c.before && (
                  <Copy muted>
                    {c.after ? "Trước: " : ""}
                    {describe(c.before)}
                  </Copy>
                )}
                {c.after && (
                  <Copy>
                    {c.before ? "Sau: " : ""}
                    {describe(c.after)}
                  </Copy>
                )}
                {!!c.reason && (
                  <Copy small muted>
                    {c.reason}
                  </Copy>
                )}
              </Toggle>
            ))
          )}
          {apply.error && <Copy>{errorMessage(apply.error)}</Copy>}
          {data.changes.length > 0 && (
            <Button
              title={
                apply.isPending
                  ? "Đang áp dụng…"
                  : `Áp dụng ${chosen.length} thay đổi`
              }
              disabled={apply.isPending || chosen.length === 0}
              onPress={() => apply.mutate()}
            />
          )}
        </>
      ) : null}
      <Button
        title="Đóng"
        secondary
        disabled={apply.isPending}
        onPress={onClose}
      />
    </Card>
  );
}

function SessionCard({
  session: s,
  busy,
  onStatus,
  onEdit,
  onDelete,
}: {
  session: ScheduleSession;
  busy: boolean;
  onStatus: (status: SessionStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Card style={{ gap: 10 }}>
      <Copy muted small>
        {s.startTime.slice(0, 5)} · {s.minutes} phút ·{" "}
        {s.activityLabel || activityLabel(s.activity)}
      </Copy>
      <Title small>{s.title}</Title>
      {!!s.note && <Copy>{s.note}</Copy>}
      <Copy muted>
        {STATUS_TEXT[s.status] ?? STATUS_TEXT.planned}
        {s.status === "done" && s.autoCompleted ? " · tự ghi nhận" : ""}
      </Copy>
      {s.status === "planned" ? (
        <>
          {!!s.link && (
            <Button title="Bắt đầu học" onPress={() => openScreen(s.link)} />
          )}
          <Button
            title="Đã học"
            secondary
            disabled={busy}
            onPress={() => onStatus("done")}
          />
          <Button
            title="Bỏ qua buổi này"
            secondary
            disabled={busy}
            onPress={() => onStatus("skipped")}
          />
        </>
      ) : (
        <Button
          title="Hoàn tác"
          secondary
          disabled={busy}
          onPress={() => onStatus("planned")}
        />
      )}
      <Button title="Sửa buổi học" secondary disabled={busy} onPress={onEdit} />
      <Button
        title="Xóa buổi học"
        secondary
        disabled={busy}
        onPress={onDelete}
      />
    </Card>
  );
}

export default function Schedule() {
  const { user } = useSession();
  const [week, setWeek] = useState(thisMonday);
  const [editing, setEditing] = useState(false);
  // Id of the session being edited; null while the form adds a new one.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<SessionInput>(() => ({
    date: dateOf(new Date()),
    startTime: "19:00",
    minutes: 30,
    activity: "custom",
    title: "",
    note: "",
    part: 5,
    level: 1,
  }));
  const q = useQuery({
    queryKey: ["schedule", user?.id, week],
    queryFn: () => service.getWeek(week),
    enabled: !!user,
  });
  const save = useMutation({
    mutationFn: () => {
      const level = draft.activity === "practice_level";
      const input = {
        ...draft,
        title: draft.title.trim(),
        part: level ? draft.part : null,
        level: level ? draft.level : null,
      };
      return editingId
        ? service.updateSession(editingId, input)
        : service.createSession(input);
    },
    onSuccess: () => {
      setEditing(false);
      setEditingId(null);
      setDraft({ ...draft, title: "", note: "" });
      const target = mondayOf(draft.date);
      if (target !== week) setWeek(target);
      else void q.refetch();
    },
  });
  const startEdit = (s: ScheduleSession) => {
    save.reset();
    setEditingId(s.id);
    setDraft({
      date: s.date,
      startTime: s.startTime.slice(0, 5),
      minutes: s.minutes,
      activity: s.activity,
      title: s.title,
      note: s.note || "",
      part: s.part ?? 5,
      level: s.level ?? 1,
    });
    setEditing(true);
  };
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: SessionStatus }) =>
      service.updateSession(id, { status }),
    onSuccess: () => q.refetch(),
    onError: (e) => Alert.alert("Chưa cập nhật được", errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => service.deleteSession(id),
    onSuccess: () => q.refetch(),
    onError: (e) => Alert.alert("Chưa xóa được", errorMessage(e)),
  });
  const archive = useMutation({
    mutationFn: (id: string) => service.deletePlan(id),
    onSuccess: () => q.refetch(),
    onError: (e) => Alert.alert("Chưa dừng được kế hoạch", errorMessage(e)),
  });
  const exportIcs = useMutation({
    mutationFn: () => service.exportIcs(),
    onError: (e) => setNotice(errorMessage(e)),
  });
  const plan = q.data?.activePlan ?? null;
  const completion = q.data?.completion;
  const sessions = q.data?.sessions ?? [];
  const byDate = sessions.reduce<Record<string, ScheduleSession[]>>(
    (all, s) => ({ ...all, [s.date]: [...(all[s.date] ?? []), s] }),
    {},
  );
  const current = thisMonday();
  const editingInList = !!editingId && sessions.some((x) => x.id === editingId);
  const form = (
    <Card
      color={colors.white}
      style={{ gap: 16, borderWidth: 1, borderColor: colors.line }}
    >
      <Field
        label="Tên buổi học"
        value={draft.title}
        maxLength={120}
        onChangeText={(title) => setDraft({ ...draft, title })}
      />
      <Field
        label="Ngày (năm-tháng-ngày)"
        value={draft.date}
        placeholder="2026-12-20"
        onChangeText={(date) => setDraft({ ...draft, date })}
      />
      <Field
        label="Giờ bắt đầu (05:00–23:30)"
        value={draft.startTime}
        placeholder="19:00"
        onChangeText={(startTime) => setDraft({ ...draft, startTime })}
      />
      <Field
        label="Số phút (10–180)"
        value={draft.minutes ? String(draft.minutes) : ""}
        keyboardType="number-pad"
        maxLength={3}
        onChangeText={(v) => setDraft({ ...draft, minutes: Number(v) || 0 })}
      />
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 14,
          color: colors.navy,
        }}
      >
        Hoạt động
      </Text>
      <Chips
        items={ACTIVITY_OPTIONS}
        value={draft.activity}
        onChange={(activity) => setDraft({ ...draft, activity })}
      />
      {draft.activity === "practice_level" && (
        <>
          <Chips
            items={PARTS}
            value={draft.part ?? 5}
            onChange={(part) => setDraft({ ...draft, part })}
          />
          <Chips
            items={LEVELS}
            value={draft.level ?? 1}
            onChange={(level) => setDraft({ ...draft, level })}
          />
        </>
      )}
      <Field
        label="Ghi chú"
        multiline
        maxLength={500}
        value={draft.note}
        onChangeText={(note) => setDraft({ ...draft, note })}
      />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <Button
        title={
          save.isPending
            ? "Đang lưu…"
            : editingId
              ? "Lưu thay đổi"
              : "Lưu buổi học"
        }
        disabled={
          save.isPending ||
          !draft.title.trim() ||
          !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.startTime) ||
          draft.minutes < 10 ||
          draft.minutes > 180
        }
        onPress={() => save.mutate()}
      />
    </Card>
  );
  return (
    <Detail title="Thời khóa biểu" auth>
      <Card
        color={colors.white}
        style={{ gap: 12, borderWidth: 1, borderColor: colors.line }}
      >
        <Title small>{plan?.title || "Dành thời gian cho mục tiêu"}</Title>
        {!!plan?.summary && <Copy muted>{plan.summary}</Copy>}
        <Copy muted>
          {completion
            ? `${completion.done}/${completion.total} buổi đã học trong tuần`
            : "Một nhịp học đều đặn, một bước tiến mỗi ngày."}
        </Copy>
        <Chips
          items={[
            { value: "prev", label: "Tuần trước" },
            { value: "now", label: "Tuần này" },
            { value: "next", label: "Tuần sau" },
          ]}
          value={week === current ? "now" : ""}
          onChange={(v) =>
            setWeek(
              v === "now" ? current : addDays(week, v === "next" ? 7 : -7),
            )
          }
        />
        <Copy>
          {dayLabel(week)} → {dayLabel(addDays(week, 6))}
        </Copy>
      </Card>
      {q.data?.suggestAdjust && plan && !adjusting && (
        <Card color={colors.softYellow} style={{ gap: 12 }}>
          <Copy>
            Tuần trước bạn hoàn thành dưới 60% buổi học. Nhờ trợ lý gợi ý điều
            chỉnh lịch?
          </Copy>
          <Button
            title="Gợi ý điều chỉnh"
            yellow
            onPress={() => setAdjusting(true)}
          />
        </Card>
      )}
      {adjusting && (
        <AdjustPanel
          onClose={() => setAdjusting(false)}
          onApplied={(start) => {
            setAdjusting(false);
            if (start && start !== week) setWeek(start);
            else void q.refetch();
          }}
        />
      )}
      {!!notice && <Copy>{notice}</Copy>}
      <Button
        title={
          editing
            ? editingId
              ? "Đóng sửa buổi học"
              : "Đóng thêm buổi học"
            : "Thêm buổi học"
        }
        onPress={() => {
          save.reset();
          if (editing && editingId)
            setDraft((d) => ({ ...d, title: "", note: "" }));
          setEditingId(null);
          setEditing(!editing);
        }}
      />
      <Button
        title={exportIcs.isPending ? "Đang chuẩn bị lịch…" : "Xuất lịch (.ics)"}
        secondary
        disabled={exportIcs.isPending}
        onPress={() => {
          setNotice("");
          exportIcs.mutate();
        }}
      />
      {plan ? (
        <>
          {!adjusting && (
            <Button
              title="Nhờ trợ lý điều chỉnh lịch"
              secondary
              onPress={() => setAdjusting(true)}
            />
          )}
          <Button
            title="Dừng kế hoạch hiện tại"
            secondary
            disabled={archive.isPending}
            onPress={() =>
              Alert.alert(
                "Dừng kế hoạch này?",
                "Các buổi đã lên lịch từ hôm nay sẽ được xóa. Buổi đã học vẫn được giữ lại.",
                [
                  { text: "Giữ lại", style: "cancel" },
                  {
                    text: "Dừng kế hoạch",
                    style: "destructive",
                    onPress: () => archive.mutate(plan.id),
                  },
                ],
              )
            }
          />
        </>
      ) : (
        <Button
          title="Lập kế hoạch cùng trợ lý"
          secondary
          onPress={() => router.push("/assistant")}
        />
      )}
      {editing && !editingInList && form}
      <LoadState
        query={q}
        empty={!sessions.length}
        emptyText="Tuần này chưa có buổi học nào. Hãy tự thêm buổi học hoặc nhờ trợ lý lập kế hoạch."
      >
        {Object.keys(byDate)
          .sort()
          .map((date) => (
            <View key={date} style={{ gap: 12 }}>
              <Title small>
                {dayLabel(date)}
                {date === dateOf(new Date()) ? " · Hôm nay" : ""}
              </Title>
              {byDate[date]
                .sort((a, b) => a.startTime.localeCompare(b.startTime))
                .map((s) =>
                  editing && editingInList && s.id === editingId ? (
                    <View key={s.id}>{form}</View>
                  ) : (
                    <SessionCard
                      key={s.id}
                      session={s}
                      busy={update.isPending || remove.isPending}
                      onStatus={(status) => update.mutate({ id: s.id, status })}
                      onEdit={() => startEdit(s)}
                      onDelete={() =>
                        Alert.alert("Xóa buổi học?", s.title, [
                          { text: "Giữ lại", style: "cancel" },
                          {
                            text: "Xóa",
                            style: "destructive",
                            onPress: () => remove.mutate(s.id),
                          },
                        ])
                      }
                    />
                  ),
                )}
            </View>
          ))}
      </LoadState>
    </Detail>
  );
}
