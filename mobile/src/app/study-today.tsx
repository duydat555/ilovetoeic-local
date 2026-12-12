import React from "react";
import { Text, View } from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { SheetBody, StateBlock } from "../components/sheet-ui";
import { tint } from "../components/dash";
import { colors, fonts, radius } from "../core/theme";
import { useSession } from "../core/session";
import { studyTimeService } from "../services/progress";
import { formatMinutes, wholeMinutes } from "../features/format-duration";

/** Figma O-11: today's study time (small sheet). */
export default function StudyToday() {
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["weekly", user?.id],
    queryFn: studyTimeService.getWeekly,
    enabled: !!user,
  });
  const d = q.data?.data;
  const min = wholeMinutes(d?.todayMinutes ?? 0);
  const goal = d?.dailyGoalMinutes ?? 30;
  const ratio = Math.min(1, goal ? min / goal : 0);
  const text = formatMinutes(min);
  return (
    <SheetBody title="Thời gian học hôm nay">
      {!user && (
        <StateBlock kind="empty" message="Đăng nhập để xem thời gian học." />
      )}
      {q.isPending && !!user && <StateBlock kind="loading" />}
      {q.isError && <StateBlock kind="error" onRetry={() => q.refetch()} />}
      {d && (
        <>
          <Text
            style={{
              fontFamily: fonts.bold,
              fontSize: 30,
              lineHeight: 36,
              color: colors.navy,
            }}
          >
            {text}
          </Text>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              color: colors.textSecondary,
            }}
          >
            Mục tiêu ngày {goal} phút ·{" "}
            {min >= goal ? "Đã đạt" : `Còn ${formatMinutes(goal - min)}`}
          </Text>
          <View
            style={{
              height: 8,
              borderRadius: 4,
              backgroundColor: tint.track,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                width: `${ratio * 100}%`,
                height: "100%",
                backgroundColor: colors.yellow,
              }}
            />
          </View>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              color: colors.textSecondary,
            }}
          >
            Tự động ghi nhận khi bạn mở app
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/daily-goal")}
            style={{
              height: 54,
              borderRadius: radius.lg,
              backgroundColor: tint.card,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 17,
                color: colors.navy,
              }}
            >
              Đổi mục tiêu ngày
            </Text>
          </Pressable>
        </>
      )}
    </SheetBody>
  );
}
