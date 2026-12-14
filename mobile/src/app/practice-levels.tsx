import React, { useMemo, useState } from "react";
import { View, Text } from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { TabScreen, Block } from "../components/dash";
import { LevelPicker } from "../components/practice-cards";
import { PrimaryButton } from "../components/figma-ui";
import { ActionButton, ActionMenu, ActionRow } from "../components/actions";
import { Segmented } from "../components/sheet-ui";
import { BoneyardSkeleton, ErrorState, Copy } from "../components/ui";
import { Check } from "lucide-react-native";
import { colors, fonts, partNames } from "../core/theme";
import { useSession } from "../core/session";
import { useFeatureFlags } from "../core/features";
import { learningApi } from "../services/learning";
import { aiLearning } from "../services/ai-learning";
import { practiceProgress, wrongCounts } from "../services/practice-progress";
import { levelAttempt } from "../features/practice";
/** Web default: every Part starts at Level 3 (Trung bình). */
const DEFAULT_LEVEL = 3;
export default function PracticeLevels() {
  const { user } = useSession();
  const flags = useFeatureFlags();
  // Deep link (e.g. from the study schedule): ?part=5&level=2.
  const link = useLocalSearchParams<{ part?: string; level?: string }>();
  const linkPart = Number(link.part);
  const linkLevel = Number(link.level);
  const linked =
    Number.isInteger(linkPart) &&
    linkPart >= 1 &&
    linkPart <= 7 &&
    Number.isInteger(linkLevel) &&
    linkLevel >= 1 &&
    linkLevel <= 5;
  const [skill, setSkill] = useState(
    linked && linkPart >= 5 ? "reading" : "listening",
  );
  const [levels, setLevels] = useState<Record<number, number>>(
    linked ? { [linkPart]: linkLevel } : {},
  );
  const summary = useQuery({
    queryKey: ["levels"],
    queryFn: learningApi.summary,
    enabled: flags.allowed("mock_test"),
  });
  const stats = useQuery({
    queryKey: ["level-stats", user?.id],
    queryFn: practiceProgress.levels,
    enabled: !!user && flags.allowed("mock_test"),
  });
  const attempts = useQuery({
    queryKey: ["attempts", user?.id],
    queryFn: practiceProgress.attempts,
    enabled: !!user && flags.allowed("mock_test"),
  });
  const wrong = useQuery({
    queryKey: ["wrong-level", user?.id],
    queryFn: practiceProgress.wrong,
    enabled: !!user && flags.allowed("mock_test"),
  });
  // Optional suggestion: any failure simply hides the card.
  const recommendation = useQuery({
    queryKey: ["ai-recommendations", user?.id],
    queryFn: aiLearning.recommendations,
    enabled: !!user && flags.allowed("mock_test"),
    retry: false,
  });
  const focus = recommendation.isError ? null : recommendation.data?.focus;
  const mastery =
    focus && focus.mastery != null
      ? Math.round(Math.min(1, Math.max(0, focus.mastery)) * 100)
      : null;
  const applyFocus = (part: number, level: number) => {
    setSkill(part >= 5 ? "reading" : "listening");
    setLevels((old) => ({ ...old, [part]: level }));
  };
  const wrongByLevel = useMemo(() => wrongCounts(wrong.data), [wrong.data]);
  const levelAttempts = useMemo(
    () =>
      (attempts.data ?? []).flatMap((a) => {
        const parsed = levelAttempt(a);
        return parsed ? [{ ...parsed, attempt: a }] : [];
      }),
    [attempts.data],
  );
  return (
    <TabScreen
      title="Luyện theo Level"
      subtitle="Chọn độ khó phù hợp, vững từng Part"
      avatarUri={user?.avatar}
      back="Luyện tập"
      actions={false}
    >
      <Block>
        {flags.loading ? (
          <BoneyardSkeleton />
        ) : !flags.allowed("mock_test") ? (
          <Copy muted>Nội dung này chưa được mở cho tài khoản của bạn.</Copy>
        ) : (
          <>
            {!!focus && (
              <View
                accessibilityLabel="Gợi ý luyện tập"
                style={{
                  backgroundColor: colors.softYellow,
                  borderRadius: 16,
                  padding: 16,
                  gap: 10,
                }}
              >
                <Copy muted>Gợi ý cho bạn</Copy>
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 20,
                    color: colors.navy,
                  }}
                >
                  Part {focus.part} · Level {focus.level}
                </Text>
                {!!focus.reason && <Copy>{focus.reason}</Copy>}
                {mastery != null && (
                  <View style={{ gap: 6 }}>
                    <Copy small muted>
                      Mức vững ước tính {mastery}% · dựa trên {focus.answered}{" "}
                      câu bạn đã làm
                    </Copy>
                    <View
                      accessibilityRole="progressbar"
                      accessibilityValue={{ min: 0, max: 100, now: mastery }}
                      style={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: colors.line,
                      }}
                    >
                      <View
                        style={{
                          width: `${mastery}%`,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: colors.navy,
                        }}
                      />
                    </View>
                  </View>
                )}
                <PrimaryButton
                  title="Luyện ngay"
                  onPress={() => applyFocus(focus.part, focus.level)}
                />
              </View>
            )}
            <View
              style={{
                backgroundColor: colors.blue,
                borderRadius: 16,
                padding: 16,
                gap: 10,
              }}
            >
              <Copy muted>Level trung bình</Copy>
              <Text
                style={{
                  fontFamily: fonts.bold,
                  fontSize: 32,
                  color: colors.navy,
                }}
              >
                {stats.data?.average_level != null
                  ? stats.data.average_level.toFixed(1).replace(".", ",")
                  : "—"}
              </Text>
              <Copy muted>
                {user
                  ? `Tính từ ${stats.data?.parts.length || 0} Part đã đạt 70%`
                  : "Đăng nhập để theo dõi các Part đã đạt."}
              </Copy>
            </View>
            {stats.error && (
              <ErrorState
                error={stats.error}
                onRetry={() => void stats.refetch()}
              />
            )}
            <View style={{ flexDirection: "row", gap: 4 }}>
              {partNames.map((_, i) => (
                <View key={i} style={{ flex: 1, alignItems: "center", gap: 8 }}>
                  <Copy small muted>
                    P{i + 1}
                  </Copy>
                  <Text
                    style={{
                      fontFamily: fonts.bold,
                      fontSize: 20,
                      color: colors.navy,
                    }}
                  >
                    {stats.data?.parts.find((p) => p.part === i + 1)
                      ?.max_level || "—"}
                  </Text>
                </View>
              ))}
            </View>
            <ActionRow justify="space-between">
              <View style={{ flex: 1, minWidth: 160 }}>
                <Segmented
                  compact
                  options={[
                    { key: "listening", label: "Nghe" },
                    { key: "reading", label: "Đọc" },
                  ]}
                  value={skill}
                  onChange={setSkill}
                />
              </View>
              <ActionButton
                title="Cách tính Level"
                variant="ghost"
                onPress={() => router.push("/practice-rules")}
              />
            </ActionRow>
            {summary.isPending ? (
              <BoneyardSkeleton />
            ) : summary.error ? (
              <ErrorState
                error={summary.error}
                onRetry={() => void summary.refetch()}
              />
            ) : (
              partNames.map((name, i) => {
                const part = i + 1;
                if (skill === "listening" ? part > 4 : part < 5) return null;
                const level = levels[part] || DEFAULT_LEVEL;
                const count =
                  summary.data?.find(
                    (r) => r.part === part && r.level === level,
                  )?.question_count || 0;
                const mine = levelAttempts.filter(
                  (a) => a.part === part && a.level === level,
                );
                const last = mine[0]?.attempt;
                const passed = mine.some((a) => a.passed);
                const wrongCount = wrongByLevel[`${part}:${level}`] || 0;
                return (
                  <View
                    key={part}
                    style={{
                      backgroundColor: "#F4F6FA",
                      borderRadius: 20,
                      padding: 16,
                      gap: 12,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        router.push({
                          pathname: "/part-status",
                          params: { part, level },
                        })
                      }
                      style={{ minHeight: 44, justifyContent: "center" }}
                    >
                      <Text
                        style={{
                          fontFamily: fonts.medium,
                          fontSize: 17,
                          lineHeight: 26,
                          color: colors.navy,
                        }}
                      >
                        Part {part} · {name}
                      </Text>
                    </Pressable>
                    {passed && (
                      <View
                        accessibilityLabel={`Đã đạt Level ${level}`}
                        style={{
                          alignSelf: "flex-start",
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          backgroundColor: colors.softGreen,
                          borderRadius: 8,
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                        }}
                      >
                        <Check color={colors.green} size={14} />
                        <Text
                          style={{
                            fontFamily: fonts.medium,
                            fontSize: 13,
                            color: colors.green,
                          }}
                        >
                          Đã đạt
                        </Text>
                      </View>
                    )}
                    <Copy muted>
                      {count.toLocaleString("vi-VN")} câu
                      {last
                        ? ` · Lần gần nhất ${Math.round(last.accuracyRate)}% đúng`
                        : ""}
                    </Copy>
                    <LevelPicker
                      value={level}
                      onChange={(n) => setLevels({ ...levels, [part]: n })}
                    />
                    <ActionRow>
                      <View style={{ flex: 1, minWidth: 160 }}>
                        <PrimaryButton
                          title={
                            count ? `Luyện Level ${level}` : "Chưa có câu hỏi"
                          }
                          disabled={!count}
                          onPress={() =>
                            router.push({
                              pathname: "/practice-runner",
                              params: { part, level },
                            })
                          }
                        />
                      </View>
                      <ActionMenu
                        accessibilityLabel={`Thao tác khác Part ${part}`}
                        title={`Part ${part} · Level ${level}`}
                        items={[
                          ...(wrongCount > 0
                            ? [
                                {
                                  label: `Luyện lại ${wrongCount} câu sai`,
                                  onPress: () =>
                                    router.push({
                                      pathname: "/practice-runner",
                                      params: {
                                        part,
                                        level,
                                        wrongSource: "level",
                                      },
                                    }),
                                },
                              ]
                            : []),
                          {
                            label: "Trạng thái & câu sai",
                            onPress: () =>
                              router.push({
                                pathname: "/part-status",
                                params: { part, level },
                              }),
                          },
                        ]}
                      />
                    </ActionRow>
                  </View>
                );
              })
            )}
          </>
        )}
      </Block>
    </TabScreen>
  );
}
