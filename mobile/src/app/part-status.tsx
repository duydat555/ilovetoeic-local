import { useFeatureFlags } from "../core/features";
import React from "react";
import { Alert } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { SheetBody } from "../components/sheet-ui";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { ActionButton, ActionMenu, ActionRow } from "../components/actions";
import { Copy, BoneyardSkeleton, ErrorState } from "../components/ui";
import { useSession } from "../core/session";
import {
  invalidatePracticeProgress,
  practiceProgress,
} from "../services/practice-progress";
import { levelAttempt } from "../features/practice";
import { errorMessage } from "../core/api";
export default function PartStatus() {
  const flags = useFeatureFlags();
  const p = useLocalSearchParams<{ part: string; level: string }>();
  const part = Number(p.part);
  const level = Number(p.level);
  const valid =
    Number.isInteger(part) &&
    part >= 1 &&
    part <= 7 &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= 5;
  const { user } = useSession();
  const cache = useQueryClient();
  const attempts = useQuery({
    queryKey: ["attempts", user?.id],
    queryFn: practiceProgress.attempts,
    enabled: !!user && valid && flags.allowed("mock_test"),
  });
  const wrong = useQuery({
    queryKey: ["wrong-level", user?.id],
    queryFn: practiceProgress.wrong,
    enabled: !!user && valid && flags.allowed("mock_test"),
  });
  const history =
    attempts.data?.filter((a) => {
      const parsed = levelAttempt(a);
      return parsed?.part === part && parsed.level === level;
    }) || [];
  const count =
    wrong.data?.filter((q) => q.part === part && q.level === level).length || 0;
  const clear = useMutation({
    mutationFn: () => practiceProgress.clear(part, level),
    onSuccess: () => {
      void invalidatePracticeProgress(cache);
      Alert.alert("Đã xóa lịch sử", `Part ${part} · Level ${level}`);
      router.back();
    },
  });
  if (flags.loading)
    return (
      <SheetBody title="Trạng thái học tập">
        <BoneyardSkeleton />
      </SheetBody>
    );
  if (!flags.allowed("mock_test"))
    return (
      <SheetBody title="Trạng thái học tập">
        <Copy>Nội dung này chưa được mở cho tài khoản của bạn.</Copy>
        <TextButton title="Đóng" onPress={() => router.back()} />
      </SheetBody>
    );
  return (
    <SheetBody
      title={valid ? `Part ${part} · Level ${level}` : "Trạng thái học tập"}
      subtitle={valid ? "Trạng thái học tập" : undefined}
    >
      {!valid ? (
        <Copy>Không tìm thấy Part hoặc Level này.</Copy>
      ) : !user ? (
        <>
          <Copy muted>Đăng nhập để xem tiến độ và câu sai của bạn.</Copy>
          <PrimaryButton
            title="Đăng nhập"
            onPress={() => router.push("/login")}
          />
        </>
      ) : attempts.isPending || wrong.isPending ? (
        <BoneyardSkeleton />
      ) : attempts.error || wrong.error ? (
        <ErrorState
          error={attempts.error || wrong.error}
          onRetry={() => {
            void attempts.refetch();
            void wrong.refetch();
          }}
        />
      ) : (
        <>
          <Copy>
            {history.length} lượt đã hoàn thành · {count} câu cần ôn
          </Copy>
          <Copy muted>
            {history[0]
              ? `Lần gần nhất: ${Math.round(history[0].accuracyRate)}% đúng · ${new Date(history[0].completedAt).toLocaleDateString("vi-VN")}`
              : "Bạn chưa hoàn thành lượt luyện nào ở mức này."}
          </Copy>
          {clear.error && <Copy>{errorMessage(clear.error)}</Copy>}
          <ActionRow>
            <ActionButton
              variant="primary"
              title="Bắt đầu lượt luyện mới"
              onPress={() =>
                router.replace({
                  pathname: "/practice-runner",
                  params: { part, level },
                })
              }
            />
            {count > 0 && (
              <ActionButton
                title={`Luyện lại ${count} câu sai`}
                onPress={() =>
                  router.replace({
                    pathname: "/practice-runner",
                    params: { part, level, wrongSource: "level" },
                  })
                }
              />
            )}
            <ActionMenu
              accessibilityLabel="Thao tác khác"
              items={[
                {
                  label: "Xem danh sách câu sai",
                  disabled: !count,
                  onPress: () =>
                    router.push({
                      pathname: "/wrong-questions",
                      params: { part, level },
                    }),
                },
                {
                  label: clear.isPending
                    ? "Đang xóa lịch sử…"
                    : "Xóa lịch sử Part và Level này",
                  destructive: true,
                  disabled: clear.isPending || (!history.length && !count),
                  onPress: () =>
                    Alert.alert(
                      "Xóa lịch sử?",
                      `Lượt học, câu sai và bài đang làm của Part ${part} · Level ${level} sẽ được dọn. Câu đã lưu và ghi chú vẫn giữ nguyên.`,
                      [
                        { text: "Giữ lại", style: "cancel" },
                        {
                          text: "Xóa lịch sử",
                          style: "destructive",
                          onPress: () => clear.mutate(),
                        },
                      ],
                    ),
                },
              ]}
            />
          </ActionRow>
        </>
      )}
      <TextButton title="Đóng" onPress={() => router.back()} />
    </SheetBody>
  );
}
