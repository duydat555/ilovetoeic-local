import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  ChartNoAxesColumn,
  MessageCircle,
  Swords,
  Trophy,
} from "lucide-react-native";
import {
  OverviewTypography,
  Banner,
  Block,
  HScroll,
  ListGroup,
  PartCard,
  ProgressCard,
  ScoreChart,
  SectionHeader,
  TabScreen,
  TaskRow,
  WeeklyChart,
} from "../../components/dash";
import { PrimaryButton, TextButton } from "../../components/figma-ui";
import { Notice } from "../../components/auth";
import { StateBlock } from "../../components/sheet-ui";
import { useFeatureFlags } from "../../core/features";
import { api, mediaUrl } from "../../core/api";
import { useSession } from "../../core/session";
import { openScreen } from "../../features/navigation";
import { gamificationService, studyTimeService } from "../../services/progress";
import { getWords } from "../../services/vocabulary";
import { learningApi } from "../../services/learning";
import { practiceProgress } from "../../services/practice-progress";

const DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export default function Dashboard() {
  const { user } = useSession();
  const flags = useFeatureFlags();
  const on = !!user;
  const weekly = useQuery({
    queryKey: ["weekly", user?.id],
    queryFn: studyTimeService.getWeekly,
    enabled: on,
  });
  const radar = useQuery({
    queryKey: ["radar", user?.id],
    queryFn: gamificationService.getSkillsRadar,
    enabled: on,
  });
  const prediction = useQuery({
    queryKey: ["prediction", user?.id],
    queryFn: gamificationService.getPrediction,
    enabled: on,
  });
  const level = useQuery({
    queryKey: ["level", user?.id],
    queryFn: gamificationService.getLevelInfo,
    enabled: on,
  });
  const attempts = useQuery({
    queryKey: ["attempts", user?.id],
    queryFn: practiceProgress.attempts,
    enabled: on,
  });

  const vocabulary = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: on && flags.allowed("vocabulary"),
  });
  const sourceSummary = useQuery({
    queryKey: ["levels"],
    queryFn: learningApi.summary,
    enabled: flags.allowed("mock_test"),
  });
  const listeningWrong = useQuery({
    queryKey: ["dashboard-listening-wrong", user?.id],
    queryFn: async () => {
      const [level, test] = await Promise.all([
        api<{ data: { questionId: string; part: number }[] }>(
          "/wrong-questions?source_type=level",
        ),
        api<{ data: { questionId: string; part: number }[] }>(
          "/wrong-questions?source_type=test",
        ),
      ]);
      return {
        data: [
          ...new Map(
            [...level.data, ...test.data].map((q) => [q.questionId, q]),
          ).values(),
        ],
      };
    },
    enabled: on && flags.allowed("listening"),
  });
  const target = user?.targetScore ?? 750;
  const all = [weekly, radar, prediction, level, attempts];
  const loadingFirst = on && all.every((x) => x.isPending);
  const failed = on && all.some((x) => x.isError);
  const reached = !!user && user.currentScore >= target && target > 0;
  const weak = radar.data?.data.weakestPart;
  const rd = radar.data?.data;
  const pred = prediction.data?.data;
  const days = weekly.data?.data.days;
  const scores = (attempts.data ?? [])
    .filter((a) => a.mode === "exam" && typeof a.totalScore === "number")
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
    .slice(-5)
    .map((a) => a.totalScore as number);
  const hm = (min: number) =>
    min >= 60 ? `${Math.floor(min / 60)} giờ ${min % 60} phút` : `${min} phút`;
  const goalWeek = (weekly.data?.data.dailyGoalMinutes ?? 0) * 7;

  const reviewCount = vocabulary.data?.filter((w) => !w.remembered).length;
  const recommendedPart = weak?.partNumber ?? 5;
  const recommendedSource = sourceSummary.data?.find(
    (q) => q.part === recommendedPart && q.level === 1,
  );
  const listeningWrongCount = listeningWrong.data?.data.filter(
    (q) => q.part >= 1 && q.part <= 4,
  ).length;
  const canPractice = !user || flags.allowed("mock_test");
  const canVocabulary = !user || flags.allowed("vocabulary");
  const canListen = !user || flags.allowed("listening");
  const taskCount = [canPractice, canVocabulary, canListen].filter(
    Boolean,
  ).length;
  const openPrivate = (path: string) =>
    user ? router.push(path as never) : router.push("/login");
  const explore = [
    (!user || flags.allowed("ranking")) && {
      icon: Trophy,
      title: "Xếp hạng",
      detail: "Xem vị trí của bạn",
      onPress: () => openPrivate("/ranking"),
    },
    (!user || flags.allowed("arena")) && {
      icon: Swords,
      title: "Thách đấu",
      detail: "Đối đầu cùng học viên khác",
      onPress: () => openPrivate("/arena"),
    },
    {
      icon: MessageCircle,
      title: "Cộng đồng",
      detail: "Trao đổi và hỏi đáp",
      onPress: () => openPrivate("/community"),
    },
    {
      icon: ChartNoAxesColumn,
      title: "Hoạt động theo Part",
      detail: "Xem câu đã luyện theo từng Part",
      onPress: () => openPrivate("/activity"),
    },
  ].filter(Boolean) as React.ComponentProps<typeof ListGroup>["items"];

  return (
    <OverviewTypography>
      <TabScreen
        pinnedHeader
        title="Tổng quan"
        subtitle={
          user
            ? `${user.name} · Mục tiêu ${target}`
            : "Mỗi ngày một bước, tự tin hơn"
        }
        avatarUri={user?.avatar ? mediaUrl(user.avatar, "image") : null}
      >
        {failed && (
          <Block>
            <Notice tone="error">
              Chưa cập nhật được số liệu mới. Đang giữ dữ liệu đã tải gần nhất.
            </Notice>
            <TextButton
              title="Thử lại"
              onPress={() => all.forEach((x) => void x.refetch())}
            />
          </Block>
        )}
        {reached ? (
          <Banner
            dots
            line1="Bạn đã đạt mục tiêu"
            line2={`${target} điểm!`}
            action="Đặt mục tiêu mới"
            onPress={() => router.push("/set-goal")}
          />
        ) : (
          <Banner
            dots
            line1="Thi thử 200 câu,"
            line2="biết ngay điểm"
            action="Làm đề ngay"
            onPress={() => router.navigate("/(tabs)/tests")}
          />
        )}

        <Block>
          <SectionHeader
            title="Việc hôm nay"
            count={taskCount}
            link="Xem tất cả"
            onLink={() => router.navigate("/(tabs)/practice")}
          />
          {canPractice && (
            <TaskRow
              compact
              highlight
              lead={
                recommendedSource
                  ? String(recommendedSource.question_count)
                  : "—"
              }
              unit="câu"
              title={`Luyện Part ${recommendedPart}`}
              detail={
                weak
                  ? `Thấp nhất của bạn: đúng ${Math.round(weak.accuracy)}%`
                  : "Chọn Part và Level vừa sức"
              }
              note={recommendedSource ? "Level 1" : "Luyện theo Level"}
              onPress={() =>
                recommendedSource
                  ? router.push({
                      pathname: "/practice-runner",
                      params: { part: recommendedPart, level: 1 },
                    })
                  : router.push("/practice-levels")
              }
            />
          )}
          {canVocabulary && (
            <TaskRow
              compact
              lead={reviewCount === undefined ? "—" : String(reviewCount)}
              unit="từ"
              title="Ôn từ vựng"
              detail={
                user
                  ? "Các từ trong sổ tay cần ôn"
                  : "Đăng nhập để xem từ cần ôn"
              }
              note="Flashcard"
              onPress={() => openPrivate("/vocabulary-study")}
            />
          )}
          {canListen && (
            <TaskRow
              compact
              lead={
                listeningWrongCount === undefined
                  ? "—"
                  : String(listeningWrongCount)
              }
              unit="câu"
              title="Nghe chép"
              detail="Các câu nghe sai gần đây"
              note="Nghe & Shadowing"
              onPress={() => openPrivate("/listening")}
            />
          )}
        </Block>

        {loadingFirst ? (
          <Block>
            <StateBlock kind="loading" />
          </Block>
        ) : user ? (
          <>
            <Block>
              <SectionHeader title="Tiến độ" count={4} />
            </Block>
            <View style={{ marginTop: -14 }}>
              <HScroll>
                <ProgressCard
                  tone="yellow"
                  label="Điểm hiện tại"
                  value={String(user.currentScore || 0)}
                  unit="/990"
                  note={
                    user.currentScore && user.currentScore < target
                      ? `Còn ${target - user.currentScore} điểm tới mục tiêu ${target}`
                      : `Mục tiêu ${target}`
                  }
                />
                <ProgressCard
                  tone="blue"
                  label="Ngày thi"
                  value={
                    pred?.daysRemaining != null
                      ? String(pred.daysRemaining)
                      : "—"
                  }
                  unit={pred?.daysRemaining != null ? "ngày" : undefined}
                  note={
                    user.examDate
                      ? new Date(user.examDate).toLocaleDateString("vi-VN")
                      : "Chưa đặt ngày thi"
                  }
                  onPress={() => router.push("/set-goal")}
                />
                <ProgressCard
                  tone="green"
                  label="Độ chính xác"
                  value={`${Math.round(user.accuracyRate || 0)}%`}
                  note={
                    rd
                      ? `Nghe ${Math.round(rd.listeningAccuracy)} · Đọc ${Math.round(rd.readingAccuracy)}`
                      : "Từ kết quả đã ghi nhận"
                  }
                />
                <ProgressCard
                  tone="slate"
                  label={
                    level.data
                      ? `Cấp ${level.data.data.currentLevel}`
                      : "Cấp độ"
                  }
                  value={level.data ? String(level.data.data.currentXp) : "—"}
                  unit="XP"
                  note={
                    level.data
                      ? `${level.data.data.title} · Chuỗi ${user.streakDays || 0} ngày`
                      : `Chuỗi ${user.streakDays || 0} ngày`
                  }
                  onPress={() => router.push("/xp-history")}
                />
              </HScroll>
            </View>

            {days && (
              <Block>
                <SectionHeader title="Thời gian học tuần này" />
                <WeeklyChart
                  onPress={() => router.push("/study-today")}
                  total={hm(weekly.data!.data.weeklyTotalMinutes)}
                  goal={goalWeek ? hm(goalWeek) : "—"}
                  bars={days.map((d, i) => ({
                    label: DAYS[i] ?? d.dayOfWeek,
                    minutes: d.minutes,
                    today: d.isToday,
                  }))}
                />
              </Block>
            )}

            {scores.length > 0 && (
              <Block>
                <SectionHeader
                  title="Điểm 5 đề gần nhất"
                  link="Xem tất cả"
                  onLink={() => openScreen("/history")}
                />
                <ScoreChart scores={scores} target={target} />
              </Block>
            )}

            {rd && rd.radarData.length > 0 && (
              <Block>
                <SectionHeader title="Độ chính xác theo Part" />
                <PartCard
                  prediction={
                    pred
                      ? `${pred.predictedRange[0]}–${pred.predictedRange[1]}`
                      : undefined
                  }
                  onPrediction={() => router.push("/prediction")}
                  onRows={() => router.push("/skills")}
                  rows={rd.radarData.map((p) => ({
                    label: p.part,
                    pct: p.accuracy,
                    emphasis: p.partNumber === weak?.partNumber,
                  }))}
                />
              </Block>
            )}
          </>
        ) : (
          <>
            <Block>
              <SectionHeader title="Tiến độ" count={4} />
            </Block>
            <View style={{ marginTop: -14 }}>
              <HScroll>
                <ProgressCard
                  tone="yellow"
                  label="Điểm hiện tại"
                  value="—"
                  unit="/990"
                  note="Đăng nhập để xem tiến độ"
                  onPress={() => router.push("/login")}
                />
                <ProgressCard
                  tone="blue"
                  label="Ngày thi"
                  value="—"
                  unit="ngày"
                  note="Đặt mục tiêu của bạn"
                  onPress={() => router.push("/login")}
                />
                <ProgressCard
                  tone="green"
                  label="Độ chính xác"
                  value="—"
                  note="Từ kết quả đã ghi nhận"
                  onPress={() => router.push("/login")}
                />
                <ProgressCard
                  tone="slate"
                  label="Cấp độ"
                  value="—"
                  unit="XP"
                  note="Theo dõi hành trình của bạn"
                  onPress={() => router.push("/login")}
                />
              </HScroll>
            </View>
            <Block>
              <PrimaryButton
                title="Đăng nhập để xem tiến độ"
                onPress={() => router.push("/login")}
              />
            </Block>
          </>
        )}

        <Block>
          <SectionHeader title="Khám phá" />
          <ListGroup items={explore} />
        </Block>
      </TabScreen>
    </OverviewTypography>
  );
}
