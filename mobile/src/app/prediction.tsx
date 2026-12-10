import React from "react";
import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { router } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Bot } from "lucide-react-native";
import {
  PageScreen,
  PickRow,
  StatTile,
  StateBlock,
} from "../components/sheet-ui";
import { colors, fonts } from "../core/theme";
import { useSession } from "../core/session";
import { gamificationService } from "../services/progress";
import { tint } from "../components/dash";
import { PrimaryButton } from "../components/figma-ui";
import { Notice } from "../components/auth";
import { useFeatureFlags } from "../core/features";
import { aiReviewApi, aiReviewErrorMessage } from "../services/ai-review";

const arc = (cx: number, cy: number, r: number, from: number, to: number) => {
  const p = (a: number) => [
    cx + r * Math.cos(Math.PI - a),
    cy - r * Math.sin(Math.PI - a),
  ];
  const [x1, y1] = p(from);
  const [x2, y2] = p(to);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > Math.PI ? 1 : 0} 1 ${x2} ${y2}`;
};

/** Figma O-17: predicted score gauge, listening/reading split, goal and daily advice. */
export default function Prediction() {
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["prediction", user?.id],
    queryFn: gamificationService.getPrediction,
    enabled: !!user,
  });
  const d = q.data?.data;
  const mid = d ? (d.predictedRange[0] + d.predictedRange[1]) / 2 : 0;
  const ratio = Math.max(0.02, Math.min(1, mid / 990));
  const W = 300;
  const R = 130;
  return (
    <PageScreen title="Dự đoán điểm thi" subtitle="Tính từ kết quả luyện tập">
      {!user && (
        <StateBlock kind="empty" message="Đăng nhập để xem dự đoán điểm." />
      )}
      {q.isPending && !!user && <StateBlock kind="loading" />}
      {q.isError && <StateBlock kind="error" onRetry={() => q.refetch()} />}
      {d && (
        <>
          <View style={{ alignItems: "center" }}>
            <Svg width={W + 40} height={R + 40}>
              <Path
                d={arc(W / 2 + 20, R + 14, R, 0, Math.PI)}
                stroke={tint.track}
                strokeWidth={22}
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d={arc(W / 2 + 20, R + 14, R, 0, Math.PI * ratio * 0.93)}
                stroke={colors.navy}
                strokeWidth={22}
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d={arc(
                  W / 2 + 20,
                  R + 14,
                  R,
                  Math.PI * ratio * 0.93,
                  Math.PI * ratio,
                )}
                stroke={colors.yellow}
                strokeWidth={22}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          </View>
          <View style={{ gap: 6 }}>
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 30,
                lineHeight: 36,
                color: colors.navy,
              }}
            >
              {d.predictedRange[0]}–{d.predictedRange[1]}
            </Text>
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 13,
                color: colors.textSecondary,
              }}
            >
              Khoảng điểm dự đoán · 0–990
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <StatTile
              label="Nghe dự đoán"
              value={`~${Math.round(d.predictedListening)}`}
            />
            <StatTile
              label="Đọc dự đoán"
              value={`~${Math.round(d.predictedReading)}`}
            />
          </View>
          <PickRow
            title={`Mục tiêu ${d.targetScore}`}
            note={
              d.daysRemaining != null
                ? `Còn ${d.daysRemaining} ngày${d.examDate ? ` · ${new Date(d.examDate).toLocaleDateString("vi-VN")}` : ""}`
                : "Chưa đặt ngày thi"
            }
            onPress={() => router.push("/set-goal")}
          />
          <PickRow
            title={`Khả năng đạt mục tiêu: ${Math.round(d.probability)}%`}
            note={
              d.targetScore > mid
                ? `Cần tăng ít nhất ${Math.ceil(d.targetScore - d.predictedRange[1])} điểm`
                : "Bạn đang ở mức mục tiêu"
            }
          />
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 20,
                color: colors.navy,
              }}
            >
              {d.suggestedDailyMinutes} phút mỗi ngày
            </Text>
            {!!d.aiSummary && (
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 15,
                  lineHeight: 22,
                  color: colors.textSecondary,
                }}
              >
                {d.aiSummary}
              </Text>
            )}
          </View>
        </>
      )}
      {!!user && <AiReviewCard />}
    </PageScreen>
  );
}

/** Web `AiReviewCard`: the local AI comments on the last 30 days (flag `ai_voice`). */
function AiReviewCard() {
  const flags = useFeatureFlags();
  const review = useMutation({ mutationFn: aiReviewApi.review });
  if (flags.loading || !flags.allowed("ai_voice")) return null;
  const r = review.data;
  return (
    <View
      style={{
        gap: 12,
        padding: 16,
        borderRadius: 20,
        borderCurve: "continuous",
        backgroundColor: tint.card,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Bot color={colors.navy} size={22} />
        <Text
          accessibilityRole="header"
          style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.navy }}
        >
          AI nhận xét tiến độ
        </Text>
      </View>
      {!r && !review.isError && (
        <Text style={reviewText}>
          AI đọc kết quả luyện tập 30 ngày gần nhất và gợi ý kế hoạch tuần tới.
        </Text>
      )}
      {review.isError && (
        <Notice tone="error">{aiReviewErrorMessage(review.error)}</Notice>
      )}
      {r && (
        <View style={{ gap: 10 }}>
          <Text style={[reviewText, { color: colors.navy }]}>{r.summary}</Text>
          <ReviewList title="Điểm mạnh" items={r.strengths} />
          <ReviewList title="Cần cải thiện" items={r.weaknesses} />
          <ReviewList title="Kế hoạch tuần tới" items={r.plan} />
        </View>
      )}
      <PrimaryButton
        title={
          review.isPending
            ? "AI đang phân tích…"
            : r
              ? "Phân tích lại"
              : "Nhờ AI nhận xét"
        }
        loading={review.isPending}
        disabled={review.isPending}
        onPress={() => review.mutate()}
      />
    </View>
  );
}

const reviewText = {
  fontFamily: fonts.regular,
  fontSize: 15,
  lineHeight: 22,
  color: colors.textSecondary,
};

function ReviewList({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 13,
          color: colors.textSecondary,
        }}
      >
        {title}
      </Text>
      {items.map((item, i) => (
        <Text key={`${i}-${item}`} style={[reviewText, { color: colors.navy }]}>
          • {item}
        </Text>
      ))}
    </View>
  );
}
