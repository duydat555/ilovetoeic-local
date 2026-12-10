import React from "react";
import { Text, View } from "react-native";
import Svg, { Circle, Line, Polygon, Text as SvgText } from "react-native-svg";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { PrimaryButton } from "../components/figma-ui";
import { PageScreen, PickRow, StateBlock } from "../components/sheet-ui";
import { colors, fonts } from "../core/theme";
import { useSession } from "../core/session";
import { gamificationService } from "../services/progress";

/** Figma O-19 / O-20: 7-Part radar, strongest and weakest part. */
export default function Skills() {
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["radar", user?.id],
    queryFn: gamificationService.getSkillsRadar,
    enabled: !!user,
  });
  const d = q.data?.data;
  const S = 320;
  const c = S / 2;
  const R = 105;
  const pt = (i: number, ratio: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 7;
    return [c + R * ratio * Math.cos(a), c + R * ratio * Math.sin(a)];
  };
  const poly = (f: (i: number) => number) =>
    Array.from({ length: 7 }, (_, i) => pt(i, f(i)).join(",")).join(" ");
  const parts = d?.radarData ?? [];
  const weak = d?.weakestPart;
  const strong = d?.strongestPart;
  return (
    <PageScreen
      title="Năng lực 7 Part"
      subtitle={
        d
          ? `${d.totalAnswered.toLocaleString("vi-VN")} câu đã làm`
          : "Độ chính xác theo từng Part"
      }
    >
      {!user && (
        <StateBlock kind="empty" message="Đăng nhập để xem năng lực." />
      )}
      {q.isPending && !!user && <StateBlock kind="loading" />}
      {q.isError && <StateBlock kind="error" onRetry={() => q.refetch()} />}
      {d && parts.length === 7 && (
        <>
          <View style={{ alignItems: "center" }}>
            <Svg
              width={S}
              height={S}
              accessibilityLabel="Biểu đồ radar độ chính xác 7 Part"
            >
              {[0.25, 0.5, 0.75, 1].map((r) => (
                <Polygon
                  key={r}
                  points={poly(() => r)}
                  fill="none"
                  stroke={colors.border}
                  strokeWidth={1}
                />
              ))}
              {parts.map((_, i) => {
                const [x, y] = pt(i, 1);
                return (
                  <Line
                    key={i}
                    x1={c}
                    y1={c}
                    x2={x}
                    y2={y}
                    stroke={colors.border}
                  />
                );
              })}
              <Polygon
                points={poly((i) => (parts[i].target || 80) / 100)}
                fill="none"
                stroke={colors.navy}
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
              <Polygon
                points={poly((i) => Math.max(0.03, parts[i].accuracy / 100))}
                fill="rgba(27,42,74,0.08)"
                stroke={colors.navy}
                strokeWidth={2}
              />
              {parts.map((p, i) => {
                const [x, y] = pt(i, 1.2);
                return (
                  <SvgText
                    key={p.part}
                    x={x}
                    y={y + 4}
                    fontSize={13}
                    fill={colors.navy}
                    textAnchor="middle"
                    fontFamily={fonts.regular}
                  >
                    P{p.partNumber}
                  </SvgText>
                );
              })}
              {weak && (
                <Circle
                  cx={
                    pt(
                      parts.findIndex((p) => p.partNumber === weak.partNumber),
                      weak.accuracy / 100,
                    )[0]
                  }
                  cy={
                    pt(
                      parts.findIndex((p) => p.partNumber === weak.partNumber),
                      weak.accuracy / 100,
                    )[1]
                  }
                  r={5}
                  fill={colors.yellow}
                  stroke={colors.navy}
                  strokeWidth={2}
                />
              )}
            </Svg>
          </View>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              lineHeight: 22,
              color: colors.navy,
            }}
          >
            {parts
              .map((p) => `P${p.partNumber} ${Math.round(p.accuracy)}%`)
              .join(" · ")}
          </Text>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 13,
              color: colors.textSecondary,
            }}
          >
            Đường liền: hiện tại · Nét đứt: mục tiêu {parts[0]?.target ?? 80}%
          </Text>
          {strong && (
            <PickRow
              title={`Thế mạnh · ${strong.part}`}
              note={`Đúng ${Math.round(strong.accuracy)}%`}
            />
          )}
          {weak && (
            <PickRow
              title={`Cần cải thiện · ${weak.part}`}
              note={`Đúng ${Math.round(weak.accuracy)}%`}
            />
          )}
          {weak && (
            <>
              {!!weak.tip && (
                <Text
                  style={{
                    fontFamily: fonts.regular,
                    fontSize: 15,
                    lineHeight: 22,
                    color: colors.textSecondary,
                  }}
                >
                  {weak.tip}
                </Text>
              )}
              <PrimaryButton
                title={`Luyện ${weak.part}`}
                onPress={() =>
                  router.push({
                    pathname: "/practice-runner",
                    params: { part: weak.partNumber, level: 1 },
                  })
                }
              />
            </>
          )}
        </>
      )}
      {d && parts.length !== 7 && (
        <StateBlock
          kind="empty"
          message="Chưa đủ dữ liệu cho 7 Part. Hãy luyện thêm vài câu."
        />
      )}
    </PageScreen>
  );
}
