import React, { useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Detail, LoadState } from "../components/detail";
import {
  ActionButton,
  ActionMenu,
  ActionRow,
  SelectField,
} from "../components/actions";
import { RotateCcw, Trash2 } from "lucide-react-native";
import { Card, Copy, Title } from "../components/ui";
import { practiceProgress } from "../services/practice-progress";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors } from "../core/theme";
import {
  attemptParts,
  formatDuration,
  historyStats,
  isFullAttempt,
  serializeParts,
} from "../features/test-scope";
import type { StudyAttempt } from "../../../packages/shared/src/types";

type Mode = "all" | "exam" | "practice";
export default function History() {
  const { user } = useSession();
  const cache = useQueryClient();
  const [mode, setMode] = useState<Mode>("all");
  const q = useQuery({
    queryKey: ["attempts", user?.id],
    queryFn: practiceProgress.attempts,
    enabled: !!user,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api("/study-attempts/" + encodeURIComponent(id), { method: "DELETE" }),
    onSuccess: () => {
      void q.refetch();
      for (const key of [
        "prediction",
        "level",
        "level-stats",
        "wrong",
        "summary",
      ])
        void cache.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => Alert.alert("Chưa xóa được lượt học", errorMessage(e)),
  });
  const all = q.data || [];
  const rows =
    mode === "all" ? all : all.filter((a) => (a.mode || "exam") === mode);
  const stats = historyStats(all);
  return (
    <Detail title="Lịch sử học tập" auth>
      <LoadState
        query={q}
        empty={!all.length}
        emptyText="Hoàn thành bài luyện để thấy hành trình của bạn ở đây."
      >
        <Card color={colors.blue} style={{ gap: 6 }}>
          <Copy>
            {stats.count} lượt · Chính xác trung bình {stats.accuracy}%
          </Copy>
          <Copy>
            {stats.best
              ? `Điểm cao nhất ${stats.best}/990 (L ${stats.bestListening} · R ${stats.bestReading}) · Trung bình ${stats.average}`
              : "Chưa có đề thi đầy đủ để tính điểm cao nhất."}
          </Copy>
        </Card>
        <ActionRow>
          <SelectField<Mode>
            label="Chế độ"
            value={mode}
            options={[
              { value: "all", label: "Tất cả" },
              { value: "exam", label: "Thi thử" },
              { value: "practice", label: "Luyện tập" },
            ]}
            onChange={setMode}
          />
        </ActionRow>
        {!rows.length && (
          <Card>
            <Copy muted>Chưa có lượt nào trong mục này.</Copy>
          </Card>
        )}
        {rows.map((a) => (
          <AttemptRow
            key={a.id}
            attempt={a}
            deleting={remove.isPending}
            onDelete={() =>
              Alert.alert(
                "Xóa lượt học?",
                "Tiến độ liên quan lượt này sẽ được cập nhật.",
                [
                  { text: "Giữ lại", style: "cancel" },
                  {
                    text: "Xóa",
                    style: "destructive",
                    onPress: () => remove.mutate(a.id),
                  },
                ],
              )
            }
          />
        ))}
      </LoadState>
    </Detail>
  );
}

function AttemptRow({
  attempt: a,
  deleting,
  onDelete,
}: {
  attempt: StudyAttempt;
  deleting: boolean;
  onDelete: () => void;
}) {
  const full = isFullAttempt(a);
  return (
    <Card style={{ gap: 12 }}>
      <Title small>
        {a.testName ||
          (a.part
            ? `Part ${a.part}${a.level ? ` · Level ${a.level}` : ""}`
            : "Bài luyện TOEIC")}
      </Title>
      {full && (
        <Copy>
          {a.totalScore}/990 điểm · L {a.listeningScore} · R {a.readingScore}
        </Copy>
      )}
      <Copy>
        {a.correctAnswers}/{a.totalQuestions} câu đúng ·{" "}
        {Math.round(a.accuracyRate)}%
      </Copy>
      <Copy muted>
        {a.mode === "exam"
          ? full
            ? "Thi thử đầy đủ · "
            : "Thi thử một phần · "
          : ""}
        {new Date(a.completedAt).toLocaleString("vi-VN")} ·{" "}
        {formatDuration(a.timeSpentSeconds)}
      </Copy>
      <ActionRow>
        <ActionButton
          title="Xem lại bài"
          variant="primary"
          onPress={() =>
            router.push({
              pathname: "/attempt-review",
              params: { id: a.id },
            })
          }
        />
        <ActionMenu
          accessibilityLabel="Thao tác khác"
          title="Lượt học này"
          items={[
            ...(a.testId && a.mode === "exam"
              ? [
                  {
                    label: "Thi lại",
                    icon: RotateCcw,
                    onPress: () =>
                      router.push({
                        pathname: "/test-setup",
                        params: {
                          testId: a.testId!,
                          title: a.testName || "Đề thi TOEIC",
                          mode: "exam",
                          parts: serializeParts(attemptParts(a)),
                        },
                      }),
                  },
                ]
              : []),
            {
              label: "Xóa lượt học",
              icon: Trash2,
              destructive: true,
              disabled: deleting,
              onPress: onDelete,
            },
          ]}
        />
      </ActionRow>
    </Card>
  );
}
