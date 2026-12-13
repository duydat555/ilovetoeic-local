import React, { useState, useRef } from "react";
import { FlatList, View, Text } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { TabScreen, Banner, Block } from "../../components/dash";
import { Segmented } from "../../components/sheet-ui";
import {
  ActionButton,
  ActionRow,
  SearchBox,
  SelectField,
} from "../../components/actions";
import { PrimaryButton } from "../../components/figma-ui";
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
                  compact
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
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <SearchBox
                    style={{ flex: 1 }}
                    accessibilityLabel="Tìm đề thi"
                    placeholder="Tìm tên đề hoặc năm…"
                    value={search}
                    onChangeText={setSearch}
                  />
                  <SelectField
                    label="Năm"
                    value={year}
                    options={[
                      { value: "all", label: "Mọi năm" },
                      ...years.map((y) => ({
                        value: String(y),
                        label: String(y),
                      })),
                    ]}
                    onChange={setYear}
                  />
                </View>
                {tab === "history" && user && attempts.length > 0 && (
                  <ActionRow justify="space-between">
                    <View style={{ flex: 1, minWidth: 180 }}>
                      <Copy muted>
                        {stats.best
                          ? `Cao nhất ${stats.best}/990 · Trung bình ${stats.average} · Chính xác ${stats.accuracy}%`
                          : `Chưa có đề đầy đủ · Chính xác trung bình ${stats.accuracy}%`}
                      </Copy>
                    </View>
                    <SelectField
                      label="Chế độ"
                      value={mode}
                      options={[
                        { value: "all", label: "Mọi chế độ" },
                        { value: "exam", label: "Thi thử" },
                        { value: "practice", label: "Luyện tập" },
                      ]}
                      onChange={setMode}
                    />
                  </ActionRow>
                )}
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
                    padding: 14,
                    borderRadius: 20,
                    borderCurve: "continuous",
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: "#F4F6FA",
                    gap: 12,
                  }}
                >
                  <View style={{ gap: 2 }}>
                    <Text
                      numberOfLines={2}
                      style={{
                        fontFamily: fonts.medium,
                        fontSize: 17,
                        lineHeight: 24,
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
                      {user
                        ? history.isPending
                          ? "Đang tải tiến độ"
                          : history.error
                            ? "Chưa tải được tiến độ"
                            : `${attempts.filter((a) => a.testId === item.test!.id).length} lượt đã làm`
                        : "Chưa đăng nhập"}
                    </Copy>
                  </View>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <ActionButton
                      title="Thi thử"
                      variant="primary"
                      style={{ flex: 1 }}
                      onPress={() => setup(item.test!, "exam")}
                    />
                    <ActionButton
                      title="Luyện tập"
                      style={{ flex: 1 }}
                      onPress={() => setup(item.test!, "practice")}
                    />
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
          <ActionButton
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
