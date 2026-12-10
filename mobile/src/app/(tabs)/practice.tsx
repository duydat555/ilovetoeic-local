import React from "react";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { TabScreen, Block, Banner } from "../../components/dash";
import { PracticeEntry } from "../../components/practice-cards";
import { BoneyardSkeleton, Copy, ErrorState } from "../../components/ui";
import { TextButton } from "../../components/figma-ui";
import { useSession } from "../../core/session";
import { useFeatureFlags } from "../../core/features";
import { practiceProgress } from "../../services/practice-progress";
import { levelAttempt } from "../../features/practice";
export default function Practice() {
  const { user } = useSession();
  const flags = useFeatureFlags();
  const enabled = !!user && flags.allowed("mock_test");
  const stats = useQuery({
    queryKey: ["level-stats", user?.id],
    queryFn: practiceProgress.levels,
    enabled,
  });
  const attempts = useQuery({
    queryKey: ["attempts", user?.id],
    queryFn: practiceProgress.attempts,
    enabled,
  });
  const recentAttempt = attempts.data?.find((a) => levelAttempt(a));
  const recent = recentAttempt && {
    ...recentAttempt,
    ...levelAttempt(recentAttempt)!,
  };
  return (
    <TabScreen
      title="Luyện tập"
      subtitle="Tiến bộ từng ngày, theo nhịp của bạn"
      avatarUri={user?.avatar}
    >
      {(flags.allowed("listening") || !user) && (
        <Banner
          variant="listening"
          line1="Nghe chép mỗi ngày,"
          line2="quen tai trước kỳ thi"
          action="Luyện nghe"
          onPress={() => router.push(user ? "/listening" : "/login")}
        />
      )}
      <Block>
        {flags.loading ? (
          <BoneyardSkeleton />
        ) : flags.error ? (
          <ErrorState
            error={flags.error}
            onRetry={() => void flags.refetch()}
          />
        ) : (
          <>
            {flags.allowed("mock_test") && (
              <>
                {recent && (
                  <PracticeEntry
                    highlight
                    title={`Part ${recent.part} · Level ${recent.level}`}
                    subtitle={`Lần gần nhất: ${Math.round(recent.accuracyRate)}% đúng · ${recent.correctAnswers}/${recent.totalQuestions} câu`}
                    action="Luyện thêm lượt mới"
                    onPress={() =>
                      router.push({
                        pathname: "/practice-runner",
                        params: { part: recent.part, level: recent.level },
                      })
                    }
                  />
                )}
                <PracticeEntry
                  title="Luyện theo Level"
                  subtitle={
                    stats.data?.average_level != null
                      ? `Trung bình ${stats.data.average_level.toFixed(1).replace(".", ",")} · ${stats.data.parts.length} Part đã đạt`
                      : "7 Part · 5 mức độ, từ cơ bản đến nâng cao"
                  }
                  action="Chọn Part và Level"
                  onPress={() => router.push("/practice-levels")}
                />
                <TextButton
                  title="Tìm Level phù hợp với bạn"
                  onPress={() => router.push("/placement")}
                />
              </>
            )}
            {flags.allowed("grammar") && (
              <PracticeEntry
                title="Ngữ pháp"
                subtitle="Luyện theo chuyên đề, kho đề hoặc độ khó"
                action="Chọn chuyên đề"
                onPress={() => router.push("/grammar")}
              />
            )}
            {flags.allowed("listening") && (
              <PracticeEntry
                title="Luyện nghe"
                subtitle="Nghe chép, luyện từ và nói theo câu mẫu"
                action="Chọn bài nghe"
                onPress={() => router.push("/listening")}
              />
            )}
            {!user && (
              <Copy muted>Đăng nhập để theo dõi tiến độ học của bạn.</Copy>
            )}
          </>
        )}
      </Block>
    </TabScreen>
  );
}
