import React, { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import {
  PageScreen,
  Segmented,
  StatTile,
  StateBlock,
} from "../components/sheet-ui";
import { PartCard, tint } from "../components/dash";
import { api, errorMessage } from "../core/api";
import { colors, fonts } from "../core/theme";
import { useSession } from "../core/session";
import type {
  StudyActivityDay,
  StudyActivityResponse,
} from "../../../packages/shared/src/types";

type Range = "day" | "month" | "year";
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shade = (n: number, max: number) => {
  if (n <= 0) return tint.card;
  const r = n / Math.max(1, max);
  return r < 0.25
    ? tint.blue
    : r < 0.5
      ? tint.bar
      : r < 0.75
        ? tint.heroEnd
        : colors.navy;
};

/** Figma O-13 / O-14 / O-15 / O-16: practice activity by day, month and year. */
export default function Activity() {
  const { user } = useSession();
  const [range, setRange] = useState<Range>("month");
  const [cursor, setCursor] = useState(() => new Date());
  const [picked, setPicked] = useState<string | null>(null);
  const year = cursor.getFullYear();
  const q = useQuery({
    queryKey: ["study-activity", user?.id, year],
    queryFn: () => api<StudyActivityResponse>(`/study-activity?year=${year}`),
    enabled: !!user,
  });
  const byDate = useMemo(() => {
    const m = new Map<string, StudyActivityDay>();
    q.data?.data.forEach((d) => m.set(d.date, d));
    return m;
  }, [q.data]);

  const inRange = (date: string) =>
    range === "year"
      ? date.startsWith(String(year))
      : range === "month"
        ? date.startsWith(
            `${year}-${String(cursor.getMonth() + 1).padStart(2, "0")}`,
          )
        : date === iso(cursor);
  const days = (q.data?.data ?? []).filter((d) => inRange(d.date));
  const total = days.reduce((s, d) => s + d.totalQuestions, 0);
  const grammar = days.reduce((s, d) => s + d.grammarQuestions, 0);
  const attempts = days.reduce((s, d) => s + d.attempts, 0);
  const active = days.filter((d) => d.totalQuestions > 0).length;

  const step = (dir: -1 | 1) => {
    const d = new Date(cursor);
    if (range === "day") d.setDate(d.getDate() + dir);
    else if (range === "month") d.setMonth(d.getMonth() + dir);
    else d.setFullYear(d.getFullYear() + dir);
    setCursor(d);
    setPicked(null);
  };
  const atEnd = (() => {
    const now = new Date();
    return range === "day"
      ? iso(cursor) >= iso(now)
      : range === "month"
        ? cursor.getFullYear() * 12 + cursor.getMonth() >=
          now.getFullYear() * 12 + now.getMonth()
        : cursor.getFullYear() >= now.getFullYear();
  })();
  const label =
    range === "day"
      ? cursor.toLocaleDateString("vi-VN")
      : range === "month"
        ? `Tháng ${cursor.getMonth() + 1}, ${year}`
        : `Năm ${year}`;

  // calendar grid (Monday first) for the month view
  const cells: (string | null)[] = [];
  if (range === "month") {
    const first = new Date(year, cursor.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7;
    for (let i = 0; i < lead; i++) cells.push(null);
    const count = new Date(year, cursor.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= count; d++)
      cells.push(iso(new Date(year, cursor.getMonth(), d)));
  }
  const monthMax = Math.max(1, ...days.map((d) => d.totalQuestions));
  const yearMonths = Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, "0")}`;
    return {
      label: `T${i + 1}`,
      n: (q.data?.data ?? [])
        .filter((d) => d.date.startsWith(key))
        .reduce((s, d) => s + d.totalQuestions, 0),
    };
  });
  const yearMax = Math.max(1, ...yearMonths.map((m) => m.n));
  const dayParts = byDate.get(iso(cursor))?.parts ?? [];
  const partMax = Math.max(1, ...dayParts.map((p) => p.questions));

  return (
    <PageScreen
      title="Hoạt động luyện tập"
      subtitle={
        q.data
          ? `Đã đồng bộ · ${new Date(q.data.updatedAt).toLocaleDateString("vi-VN")}`
          : "Số câu bạn đã làm"
      }
    >
      <Segmented
        value={range}
        onChange={(r) => {
          setRange(r);
          setPicked(null);
        }}
        options={[
          { key: "day", label: "Ngày" },
          { key: "month", label: "Tháng" },
          { key: "year", label: "Năm" },
        ]}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kỳ trước"
          onPress={() => step(-1)}
          style={arrow(false)}
        >
          <ChevronLeft color={colors.navy} size={18} />
        </Pressable>
        <Text
          style={{
            flex: 1,
            textAlign: "center",
            fontFamily: fonts.medium,
            fontSize: 17,
            color: colors.navy,
          }}
        >
          {label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kỳ sau"
          disabled={atEnd}
          onPress={() => step(1)}
          style={arrow(atEnd)}
        >
          <ChevronRight color={colors.navy} size={18} />
        </Pressable>
      </View>

      {!user && (
        <StateBlock
          kind="empty"
          message="Đăng nhập để xem hoạt động luyện tập."
        />
      )}
      {q.isPending && !!user && <StateBlock kind="loading" />}
      {q.isError && (
        <StateBlock
          kind="error"
          message={errorMessage(q.error)}
          onRetry={() => q.refetch()}
        />
      )}

      {q.isSuccess && (
        <>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <StatTile
              label="Câu đã làm"
              value={total.toLocaleString("vi-VN")}
            />
            <StatTile
              label="Câu Ngữ pháp"
              value={grammar.toLocaleString("vi-VN")}
            />
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <StatTile label="Lượt làm" value={String(attempts)} />
            <StatTile label="Ngày hoạt động" value={String(active)} />
          </View>

          {range === "month" && (
            <View style={{ gap: 12 }}>
              <Text
                style={{
                  fontFamily: fonts.medium,
                  fontSize: 15,
                  color: colors.navy,
                }}
              >
                {picked
                  ? `${new Date(picked).toLocaleDateString("vi-VN")} · ${byDate.get(picked)?.totalQuestions ?? 0} câu`
                  : `Tháng ${cursor.getMonth() + 1} · Chạm ô để xem số câu`}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {cells.map((c, i) =>
                  c ? (
                    <Pressable
                      key={c}
                      accessibilityRole="button"
                      accessibilityLabel={`${c}: ${byDate.get(c)?.totalQuestions ?? 0} câu`}
                      onPress={() => setPicked(c)}
                      style={{
                        width: "13%",
                        aspectRatio: 1,
                        borderRadius: 8,
                        backgroundColor: shade(
                          byDate.get(c)?.totalQuestions ?? 0,
                          monthMax,
                        ),
                        borderWidth: picked === c ? 2 : 0,
                        borderColor: colors.yellow,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: fonts.regular,
                          fontSize: 11,
                          color:
                            (byDate.get(c)?.totalQuestions ?? 0) / monthMax >
                            0.5
                              ? "white"
                              : colors.navy,
                        }}
                      >
                        {Number(c.slice(8))}
                      </Text>
                    </Pressable>
                  ) : (
                    <View
                      key={`b${i}`}
                      style={{ width: "13%", aspectRatio: 1 }}
                    />
                  ),
                )}
              </View>
            </View>
          )}

          {range === "year" && (
            <View style={{ gap: 10 }}>
              {yearMonths.map((m) => (
                <View
                  key={m.label}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    height: 20,
                  }}
                >
                  <Text
                    style={{
                      width: 36,
                      fontFamily: fonts.regular,
                      fontSize: 15,
                      color: colors.navy,
                    }}
                  >
                    {m.label}
                  </Text>
                  <View
                    style={{
                      flex: 1,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: tint.track,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: `${(m.n / yearMax) * 100}%`,
                        height: "100%",
                        backgroundColor: colors.navy,
                        borderRadius: 4,
                      }}
                    />
                  </View>
                  <Text
                    style={{
                      width: 52,
                      textAlign: "right",
                      fontFamily: fonts.regular,
                      fontSize: 15,
                      color: colors.textSecondary,
                    }}
                  >
                    {m.n}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {range === "day" &&
            (dayParts.length === 0 ? (
              <StateBlock
                kind="empty"
                message="Hôm nay bạn chưa làm câu nào. Bắt đầu một bài luyện để thấy số liệu ở đây."
              />
            ) : (
              <View style={{ gap: 12 }}>
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 20,
                    color: colors.navy,
                  }}
                >
                  Số câu theo Part
                </Text>
                <PartCard
                  rows={dayParts.map((p) => ({
                    label: `Part ${p.part}`,
                    pct: (p.questions / partMax) * 100,
                    emphasis: false,
                  }))}
                />
              </View>
            ))}
        </>
      )}
    </PageScreen>
  );
}

const arrow = (disabled: boolean) =>
  ({
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: disabled ? tint.track : "transparent",
    opacity: disabled ? 0.7 : 1,
  }) as const;
