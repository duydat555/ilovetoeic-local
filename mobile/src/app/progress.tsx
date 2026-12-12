import React, { useState } from "react";
import { View, Alert } from "react-native";
import { useQuery, useMutation } from "@tanstack/react-query";
import { formatMinutes } from "../features/format-duration";
import { Detail, LoadState, Field, CardList, Row } from "../components/detail";
import { Card, Title, Copy, Button } from "../components/ui";
import { studyTimeService, gamificationService } from "../services/progress";
import { useSession } from "../core/session";
import { colors } from "../core/theme";
import { errorMessage } from "../core/api";
export default function Progress() {
  const { user } = useSession();
  const [goal, setGoal] = useState("30");
  const weekly = useQuery({
    queryKey: ["weekly", user?.id],
    queryFn: studyTimeService.getWeekly,
    enabled: !!user,
  });
  const level = useQuery({
    queryKey: ["level", user?.id],
    queryFn: gamificationService.getLevelInfo,
    enabled: !!user,
  });
  const radar = useQuery({
    queryKey: ["radar", user?.id],
    queryFn: gamificationService.getSkillsRadar,
    enabled: !!user,
  });
  const prediction = useQuery({
    queryKey: ["prediction", user?.id],
    queryFn: gamificationService.getPrediction,
    enabled: !!user,
  });
  const xp = useQuery({
    queryKey: ["xp-history", user?.id],
    queryFn: () => gamificationService.getXpHistory(30),
    enabled: !!user,
  });
  const save = useMutation({
    mutationFn: () => studyTimeService.updateDailyGoal(+goal),
    onSuccess: () => {
      void weekly.refetch();
      Alert.alert("Đã lưu mục tiêu mỗi ngày");
    },
  });
  return (
    <Detail title="Hành trình tiến bộ" auth>
      <LoadState query={level}>
        {level.data && (
          <Card color={colors.blue} style={{ gap: 12 }}>
            <Title small>
              Level {level.data.data.currentLevel} · {level.data.data.title}
            </Title>
            <Title>{level.data.data.currentXp} XP</Title>
            <Copy muted>
              {level.data.data.xpRemaining} XP đến cấp độ tiếp theo
            </Copy>
          </Card>
        )}
      </LoadState>
      <Title small>Nhịp học trong tuần</Title>
      <LoadState query={weekly}>
        {weekly.data && (
          <>
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                gap: 8,
                height: 160,
              }}
            >
              {(weekly.data.data?.days ?? []).map((d) => (
                <View
                  key={d.date}
                  style={{ flex: 1, alignItems: "center", gap: 8 }}
                >
                  <Copy small>{Math.round(d.minutes)}</Copy>
                  <View
                    style={{
                      width: "100%",
                      maxWidth: 50,
                      height: Math.max(
                        4,
                        Math.min(
                          100,
                          (d.minutes / Math.max(1, d.goalMinutes)) * 100,
                        ),
                      ),
                      backgroundColor: d.isToday ? colors.yellow : colors.navy,
                      borderRadius: 8,
                    }}
                  />
                  <Copy small muted>
                    {d.dayOfWeek}
                  </Copy>
                </View>
              ))}
            </View>
            <Copy muted>
              {formatMinutes(weekly.data.data.weeklyTotalMinutes)} trong tuần ·
              Mục tiêu {weekly.data.data.dailyGoalMinutes} phút/ngày
            </Copy>
          </>
        )}
      </LoadState>
      <Field
        label="Mục tiêu mỗi ngày (5–360 phút)"
        value={goal}
        onChangeText={setGoal}
        keyboardType="number-pad"
      />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <Button
        title="Lưu mục tiêu"
        disabled={save.isPending || +goal < 5 || +goal > 360}
        onPress={() => save.mutate()}
      />
      <Title small>Năng lực theo Part</Title>
      <LoadState query={radar}>
        {radar.data?.data.radarData.map((p) => (
          <Card key={p.part} style={{ gap: 12 }}>
            <Title small>{p.fullName}</Title>
            <Copy>
              {p.accuracy}% chính xác · {p.totalAnswered} câu đã làm
            </Copy>
            <View
              style={{
                height: 6,
                backgroundColor: colors.line,
                borderRadius: 6,
              }}
            >
              <View
                style={{
                  height: 6,
                  width: `${Math.min(100, Math.max(0, p.accuracy))}%`,
                  backgroundColor: colors.navy,
                  borderRadius: 6,
                }}
              />
            </View>
            <Copy muted>{p.tip}</Copy>
          </Card>
        ))}
      </LoadState>
      <Title small>Đích đến TOEIC</Title>
      <LoadState query={prediction}>
        {prediction.data && (
          <Card style={{ gap: 12 }}>
            <Title>{prediction.data.data.predictedRange.join("–")}</Title>
            <Copy muted>
              Khoảng điểm dự đoán từ kết quả luyện tập, dùng để tham khảo.
            </Copy>
            <Copy>{prediction.data.data.aiSummary}</Copy>
            <Copy>
              Listening {prediction.data.data.predictedListening} · Reading{" "}
              {prediction.data.data.predictedReading}
            </Copy>
          </Card>
        )}
      </LoadState>
      <Title small>Những bước tiến gần đây</Title>
      <LoadState query={xp} empty={!xp.data?.data.length}>
        <CardList>
          {xp.data?.data.map((x) => (
            <Row
              key={x.id}
              title={x.description}
              subtitle={new Date(x.createdAt).toLocaleString("vi-VN")}
              right={`${x.xpAmount > 0 ? "+" : ""}${x.xpAmount} XP`}
            />
          ))}
        </CardList>
      </LoadState>
    </Detail>
  );
}
