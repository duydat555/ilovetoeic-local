import React, { useState } from "react";
import { Alert, Text, View } from "react-native";
import { router } from "expo-router";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  Square,
  SkipForward,
  StopCircle,
  Trash2,
  Undo2,
  X,
} from "lucide-react-native";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Detail, LoadState, Field } from "../components/detail";
import { Button, Card, Copy, Title } from "../components/ui";
import { PressableScale as Pressable } from "../components/motion";
import {
  ActionButton,
  ActionMenu,
  ActionRow,
  SelectField,
} from "../components/actions";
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
import { sessionDraftIssue } from "../features/schedule-validation";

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
          <ActionRow>
            <ActionButton
              title="Thử lại"
              onPress={() => void preview.refetch()}
            />
          </ActionRow>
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
        </>
      ) : null}
      <ActionRow justify="flex-end">
        <ActionButton
          title="Đóng"
          disabled={apply.isPending}
          onPress={onClose}
        />
        {!!data && data.changes.length > 0 && (
          <ActionButton
            variant="primary"
            title={
              apply.isPending
                ? "Đang áp dụng…"
                : `Áp dụng ${chosen.length} thay đổi`
            }
            disabled={apply.isPending || chosen.length === 0}
            onPress={() => apply.mutate()}
          />
        )}
      </ActionRow>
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
      <Title small lines={2}>
        {s.title}
      </Title>
      {!!s.note && <Copy lines={3}>{s.note}</Copy>}
      <Copy muted>
        {STATUS_TEXT[s.status] ?? STATUS_TEXT.planned}
        {s.status === "done" && s.autoCompleted ? " · tự ghi nhận" : ""}
      </Copy>
      <ActionRow>
        {s.status === "planned" ? (
          <>
            {!!s.link && (
              <ActionButton
                title="Bắt đầu học"
                icon={Play}
                variant="primary"
                onPress={() => openScreen(s.link)}
              />
            )}
            <ActionButton
              title="Đã học"
              icon={Check}
              disabled={busy}
              onPress={() => onStatus("done")}
            />
          </>
        ) : (
          <ActionButton
            title="Hoàn tác"
            icon={Undo2}
            disabled={busy}
            onPress={() => onStatus("planned")}
          />
        )}
        <ActionMenu
          accessibilityLabel={`Thao tác khác cho ${s.title}`}
          title="Thao tác với buổi học"
          disabled={busy}
          items={[
            ...(s.status === "planned"
              ? [
                  {
                    label: "Bỏ qua buổi này",
                    icon: SkipForward,
                    onPress: () => onStatus("skipped"),
                  },
                ]
              : []),
            { label: "Sửa buổi học", icon: Pencil, onPress: onEdit },
            {
              label: "Xóa buổi học",
              icon: Trash2,
              destructive: true,
              onPress: onDelete,
            },
          ]}
        />
      </ActionRow>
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
  const draftIssue = sessionDraftIssue(draft);
  const form = (
    <Card
      color={colors.white}
      style={{ gap: 12, borderWidth: 1, borderColor: colors.line }}
    >
      <Field
        compact
        label="Tên buổi học"
        value={draft.title}
        maxLength={120}
        onChangeText={(title) => setDraft({ ...draft, title })}
      />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Field
          compact
          containerStyle={{ flex: 1 }}
          label="Ngày (năm-tháng-ngày)"
          value={draft.date}
          placeholder="2026-12-20"
          onChangeText={(date) => setDraft({ ...draft, date })}
        />
        <Field
          compact
          containerStyle={{ flex: 1 }}
          label="Giờ bắt đầu (05:00–23:30)"
          value={draft.startTime}
          placeholder="19:00"
          onChangeText={(startTime) => setDraft({ ...draft, startTime })}
        />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Field
          compact
          containerStyle={{ flex: 1 }}
          label="Số phút (10–180)"
          value={draft.minutes ? String(draft.minutes) : ""}
          keyboardType="number-pad"
          maxLength={3}
          onChangeText={(v) => setDraft({ ...draft, minutes: Number(v) || 0 })}
        />
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 13,
              color: colors.navy,
              marginBottom: 6,
            }}
          >
            Hoạt động
          </Text>
          <SelectField
            label="Hoạt động"
            value={draft.activity}
            options={ACTIVITY_OPTIONS}
            onChange={(activity) => setDraft({ ...draft, activity })}
            style={{ minHeight: 46 }}
          />
        </View>
      </View>
      {draft.activity === "practice_level" && (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <SelectField
            label="Part"
            value={draft.part ?? 5}
            options={PARTS}
            onChange={(part) => setDraft({ ...draft, part })}
            style={{ flex: 1 }}
          />
          <SelectField
            label="Level"
            value={draft.level ?? 1}
            options={LEVELS}
            onChange={(level) => setDraft({ ...draft, level })}
            style={{ flex: 1 }}
          />
        </View>
      )}
      <Field
        compact
        lines={2}
        label="Ghi chú"
        multiline
        maxLength={500}
        value={draft.note}
        onChangeText={(note) => setDraft({ ...draft, note })}
      />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      {!!draftIssue && <Copy muted>{draftIssue}</Copy>}
      <Button
        title={
          save.isPending
            ? "Đang lưu…"
            : editingId
              ? "Lưu thay đổi"
              : "Lưu buổi học"
        }
        disabled={save.isPending || !!draftIssue}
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Title small>{plan?.title || "Dành thời gian cho mục tiêu"}</Title>
          </View>
          <ActionMenu
            accessibilityLabel="Thao tác với kế hoạch"
            title="Kế hoạch học"
            items={[
              {
                label: exportIcs.isPending
                  ? "Đang chuẩn bị lịch…"
                  : "Xuất lịch (.ics)",
                icon: Download,
                disabled: exportIcs.isPending,
                onPress: () => {
                  setNotice("");
                  exportIcs.mutate();
                },
              },
              ...(plan && !adjusting
                ? [
                    {
                      label: "Nhờ trợ lý điều chỉnh lịch",
                      icon: MessageCircle,
                      onPress: () => setAdjusting(true),
                    },
                  ]
                : []),
              ...(plan
                ? [
                    {
                      label: "Dừng kế hoạch hiện tại",
                      icon: StopCircle,
                      destructive: true,
                      disabled: archive.isPending,
                      onPress: () =>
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
                        ),
                    },
                  ]
                : [
                    {
                      label: "Lập kế hoạch cùng trợ lý",
                      icon: MessageCircle,
                      onPress: () => router.push("/assistant"),
                    },
                  ]),
            ]}
          />
        </View>
        {!!plan?.summary && <Copy muted>{plan.summary}</Copy>}
        <Copy muted>
          {completion
            ? `${completion.done}/${completion.total} buổi đã học trong tuần`
            : "Một nhịp học đều đặn, một bước tiến mỗi ngày."}
        </Copy>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ActionButton
            iconOnly
            icon={ChevronLeft}
            accessibilityLabel="Tuần trước"
            onPress={() => setWeek(addDays(week, -7))}
          />
          <View style={{ flex: 1, alignItems: "center" }}>
            <Copy>
              {dayLabel(week)} → {dayLabel(addDays(week, 6))}
            </Copy>
          </View>
          <ActionButton
            iconOnly
            icon={ChevronRight}
            accessibilityLabel="Tuần sau"
            onPress={() => setWeek(addDays(week, 7))}
          />
        </View>
        <ActionRow justify="space-between">
          <ActionButton
            title="Tuần này"
            accessibilityLabel="Tuần này"
            disabled={week === current}
            onPress={() => setWeek(current)}
          />
          <ActionButton
            variant="primary"
            icon={editing ? X : Plus}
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
        </ActionRow>
      </Card>
      {!!notice && <Copy>{notice}</Copy>}
      {q.data?.suggestAdjust && plan && !adjusting && (
        <Card color={colors.softYellow} style={{ gap: 12 }}>
          <Copy>
            Tuần trước bạn hoàn thành dưới 60% buổi học. Nhờ trợ lý gợi ý điều
            chỉnh lịch?
          </Copy>
          <ActionRow>
            <ActionButton
              title="Gợi ý điều chỉnh"
              variant="primary"
              onPress={() => setAdjusting(true)}
            />
          </ActionRow>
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
