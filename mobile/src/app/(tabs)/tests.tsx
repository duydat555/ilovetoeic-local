import React, { useState, useRef } from "react";
import { FlatList, View, Text, TextInput } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { TabScreen, Banner, Block, HScroll } from "../../components/dash";
import { Chip, Segmented } from "../../components/sheet-ui";
import { PrimaryButton, TextButton } from "../../components/figma-ui";
import {
  Card,
  Copy,
  BoneyardSkeleton,
  ErrorState,
  Title,
} from "../../components/ui";
import { colors, fonts } from "../../core/theme";
import { useFeatureFlags } from "../../core/features";
import { useSession } from "../../core/session";
import { learningApi, type TestItem } from "../../services/learning";
import { practiceProgress } from "../../services/practice-progress";
import {
  attemptParts,
  formatDuration,
  historyStats,
  isFullAttempt,
  serializeParts,
} from "../../features/test-scope";
import type { StudyAttempt } from "../../../../packages/shared/src/types";
type LibraryRow = { id: string; test?: TestItem; attempt?: StudyAttempt };
export default function Tests() {
  const list = useRef<FlatList<LibraryRow>>(null);
  const flags = useFeatureFlags();
  const { user } = useSession();
  const [tab, setTab] = useState("library");
  const [year, setYear] = useState("all");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"all" | "exam" | "practice">("all");
  const tests = useQuery({
    queryKey: ["tests"],
    queryFn: learningApi.tests,
    enabled: flags.allowed("mock_test"),
  });
  const history = useQuery({
    queryKey: ["attempts", user?.id],
    queryFn: practiceProgress.attempts,
    enabled: !!user && flags.allowed("history"),
  });
  const years = [
    ...new Set((tests.data || []).map((t) => t.year).filter(Boolean)),
  ].sort((a, b) => b - a);
  const attempts = (history.data || []).filter((a) => a.testId);
  const filtered = (tests.data || []).filter(
    (t) =>
      (year === "all" || t.year === +year) &&
      `${t.name} ${t.year}`
        .toLocaleLowerCase("vi")
        .includes(search.toLocaleLowerCase("vi")),
  );
  const stats = historyStats(attempts);
  const filteredAttempts = attempts.filter(
    (a) =>
      (mode === "all" || (a.mode || "exam") === mode) &&
      (year === "all" || a.testYear === +year) &&
      `${a.testName || ""} ${a.testYear || ""}`
        .toLocaleLowerCase("vi")
        .includes(search.toLocaleLowerCase("vi")),
  );
  const rows: LibraryRow[] =
    tab === "library"
      ? filtered.map((test) => ({ id: test.id, test }))
      : filteredAttempts.map((attempt) => ({ id: attempt.id, attempt }));
  const query = tab === "library" ? tests : history;
  const setup = (test: TestItem, mode: string) =>
    router.push({
      pathname: "/test-setup",
      params: {
        testId: test.id,
        title: `${test.source || "TOEIC"} ${test.year} · ${test.name}`,
        mode,
      },
    });
  return (
    <TabScreen
      title="Đề thi"
      subtitle="Hiểu năng lực, tự tin trước kỳ thi"
      avatarUri={user?.avatar}
      scroll={false}
    >
      {flags.loading ? (
        <Block>
          <BoneyardSkeleton />
        </Block>
      ) : !flags.allowed("mock_test") ? (
        <Block>
          <Copy muted>Nội dung này chưa được mở cho tài khoản của bạn.</Copy>
        </Block>
      ) : (
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(r) => r.id}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{ paddingBottom: 130, gap: 12 }}
          ListHeaderComponent={
            <View style={{ gap: 16 }}>
              <Banner
                line1="Thi thử như thật,"
                line2="biết ngay năng lực"
                action="Chọn đề thi"
                onPress={() => {
                  setTab("library");
                  setYear("all");
                  setSearch("");
                  setMode("all");
                  list.current?.scrollToOffset({ offset: 190, animated: true });
                }}
              />
              <Block>
                <Segmented
                  options={[
                    {
                      key: "library",
                      label: `Kho đề · ${tests.data?.length || 0}`,
                    },
                    {
                      key: "history",
                      label: `Lịch sử${user ? " · " + attempts.length : ""}`,
                    },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                <TextInput
                  accessibilityLabel="Tìm đề thi"
                  placeholder="Tìm tên đề hoặc năm…"
                  value={search}
                  onChangeText={setSearch}
                  style={{
                    backgroundColor: "#F4F6FA",
                    borderRadius: 14,
                    minHeight: 48,
                    paddingHorizontal: 16,
                    fontFamily: fonts.regular,
                    fontSize: 15,
                    color: colors.navy,
                  }}
                />
                {tab === "history" && user && attempts.length > 0 && (
                  <>
                    <Copy muted>
                      {stats.best
                        ? `Cao nhất ${stats.best}/990 · Trung bình ${stats.average} · Chính xác ${stats.accuracy}%`
                        : `Chưa có đề đầy đủ · Chính xác trung bình ${stats.accuracy}%`}
                    </Copy>
                    <HScroll>
                      {(
                        [
                          ["all", "Mọi chế độ"],
                          ["exam", "Thi thử"],
                          ["practice", "Luyện tập"],
                        ] as const
                      ).map(([key, label]) => (
                        <Chip
                          key={key}
                          label={label}
                          selected={mode === key}
                          onPress={() => setMode(key)}
                        />
                      ))}
                    </HScroll>
                  </>
                )}
                <HScroll>
                  <Chip
                    label="Tất cả"
                    selected={year === "all"}
                    onPress={() => setYear("all")}
                  />
                  {years.map((y) => (
                    <Chip
                      key={y}
                      label={String(y)}
                      selected={year === String(y)}
                      onPress={() => setYear(String(y))}
                    />
                  ))}
                </HScroll>
              </Block>
            </View>
          }
          ListEmptyComponent={
            <Block>
              {tab === "history" && !user ? (
                <Card style={{ gap: 16 }}>
                  <Copy muted>Đăng nhập để xem những lượt làm bài đã lưu.</Copy>
                  <PrimaryButton
                    title="Đăng nhập"
                    onPress={() => router.push("/login")}
                  />
                </Card>
              ) : tab === "history" && !flags.allowed("history") ? (
                <Copy muted>Lịch sử chưa được mở cho tài khoản của bạn.</Copy>
              ) : query.isPending ? (
                <BoneyardSkeleton />
              ) : query.error ? (
                <ErrorState
                  error={query.error}
                  onRetry={() => void query.refetch()}
                />
              ) : (
                <Card>
                  <Copy muted>
                    {search || year !== "all" || mode !== "all"
                      ? "Không có kết quả phù hợp. Thử thay đổi bộ lọc nhé."
                      : tab === "library"
                        ? "Chưa có đề thi trong thư viện."
                        : "Bạn chưa hoàn thành đề thi nào."}
                  </Copy>
                </Card>
              )}
            </Block>
          }
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: 20 }}>
              {item.test ? (
                <View
                  style={{
                    padding: 16,
                    borderRadius: 20,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: "#F4F6FA",
                    gap: 10,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 17,
                      lineHeight: 26,
                      color: colors.navy,
                    }}
                  >
                    {item.test.source || "TOEIC"} {item.test.year} ·{" "}
                    {item.test.name}
                  </Text>
                  <Copy muted>
                    {item.test.total_questions
                      ? `${item.test.total_questions} câu · `
                      : ""}
                    {item.test.year} ·{" "}
                    {user
                      ? history.isPending
                        ? "Đang tải tiến độ"
                        : history.error
                          ? "Chưa tải được tiến độ"
                          : `${attempts.filter((a) => a.testId === item.test!.id).length} lượt đã làm`
                      : "Chưa đăng nhập"}
                  </Copy>
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <PrimaryButton
                        title="Thi thử"
                        onPress={() => setup(item.test!, "exam")}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TextButton
                        title="Luyện tập"
                        onPress={() => setup(item.test!, "practice")}
                      />
                    </View>
                  </View>
                </View>
              ) : item.attempt ? (
                <AttemptCard attempt={item.attempt} />
              ) : null}
            </View>
          )}
        />
      )}
    </TabScreen>
  );
}

function AttemptCard({ attempt }: { attempt: StudyAttempt }) {
  const full = isFullAttempt(attempt);
  return (
    <Card
      onPress={() =>
        router.push({
          pathname: "/attempt-review",
          params: { id: attempt.id },
        })
      }
      style={{ gap: 10 }}
    >
      <Title small>{attempt.testName || "Đề thi TOEIC"}</Title>
      {full && (
        <Copy>
          {attempt.totalScore}/990 điểm · L {attempt.listeningScore} · R{" "}
          {attempt.readingScore}
        </Copy>
      )}
      <Copy>
        {attempt.correctAnswers}/{attempt.totalQuestions} câu đúng ·{" "}
        {Math.round(attempt.accuracyRate)}%
      </Copy>
      <Copy muted>
        {attempt.mode === "exam"
          ? full
            ? "Thi thử đầy đủ"
            : "Thi thử một phần"
          : "Luyện tập"}{" "}
        · {new Date(attempt.completedAt).toLocaleDateString("vi-VN")} ·{" "}
        {formatDuration(attempt.timeSpentSeconds)}
      </Copy>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Copy>Xem lại bài →</Copy>
        </View>
        {attempt.testId && (
          <TextButton
            title="Thi lại"
            onPress={() =>
              router.push({
                pathname: "/test-setup",
                params: {
                  testId: attempt.testId!,
                  title: attempt.testName || "Đề thi TOEIC",
                  mode: attempt.mode === "practice" ? "practice" : "exam",
                  parts: serializeParts(attemptParts(attempt)),
                },
              })
            }
          />
        )}
      </View>
    </Card>
  );
}
