import React from "react";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { TabScreen, Block, Banner } from "../../components/dash";
import { ContinueCard, PracticeTile } from "../../components/practice-cards";
import { BookOpenCheck, Headphones, Layers } from "lucide-react-native";
import { CardList } from "../../components/detail";
import { BoneyardSkeleton, Copy, ErrorState } from "../../components/ui";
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
      {(flags.allowed("mock_test") || !user) && (
        <Banner
          variant="listening"
          line1="Chưa biết nên bắt đầu"
          line2="từ Level nào?"
          action="Tìm Level phù hợp"
          onPress={() => router.push(user ? "/placement" : "/login")}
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
            <CardList>
              {flags.allowed("mock_test") && recent && (
                <ContinueCard
                  title={`Part ${recent.part} · Level ${recent.level}`}
                  subtitle={`Lần gần nhất: ${Math.round(recent.accuracyRate)}% đúng · ${recent.correctAnswers}/${recent.totalQuestions} câu`}
                  onPress={() =>
                    router.push({
                      pathname: "/practice-runner",
                      params: { part: recent.part, level: recent.level },
                    })
                  }
                />
              )}
              {flags.allowed("mock_test") && (
                <PracticeTile
                  icon={Layers}
                  title="Luyện theo Level"
                  subtitle={
                    stats.data?.average_level != null
                      ? `Trung bình ${stats.data.average_level.toFixed(1).replace(".", ",")} · ${stats.data.parts.length} Part đã đạt`
                      : "7 Part · 5 mức độ, từ cơ bản đến nâng cao"
                  }
                  onPress={() => router.push("/practice-levels")}
                />
              )}
              {flags.allowed("grammar") && (
                <PracticeTile
                  icon={BookOpenCheck}
                  title="Ngữ pháp"
                  subtitle="Luyện theo chuyên đề, kho đề hoặc độ khó"
                  onPress={() => router.push("/grammar")}
                />
              )}
              {flags.allowed("listening") && (
                <PracticeTile
                  icon={Headphones}
                  title="Luyện nghe"
                  subtitle="Nghe chép, luyện từ và nói theo câu mẫu"
                  onPress={() => router.push("/listening")}
                />
              )}
            </CardList>
            {!user && (
              <Copy muted>Đăng nhập để theo dõi tiến độ học của bạn.</Copy>
            )}
          </>
        )}
      </Block>
    </TabScreen>
  );
}
