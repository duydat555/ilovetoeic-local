import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { Stack } from "expo-router";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { Crown, Flame, Target } from "lucide-react-native";
import { Detail, Chips } from "../components/detail";
import {
  BoneyardSkeleton,
  Button,
  Card,
  Copy,
  ErrorState,
  Title,
} from "../components/ui";
import { tint } from "../components/dash";
import { api, mediaUrl } from "../core/api";
import { useFeatureFlags } from "../core/features";
import { useSession } from "../core/session";
import { colors, fonts, radius } from "../core/theme";

/** One learner as `/leaderboard` returns it (server sorts; it sends no rank). */
type RankingMember = {
  id: string;
  name: string;
  familyMiddleName?: string;
  cohortCode?: string;
  avatar?: string | null;
  xp: number;
  level?: number;
  streakDays: number;
  accuracyRate: number;
  totalQuestions: number;
  correctQuestions?: number;
};
type Scope = "course" | "cohort";
type LeaderboardResponse = {
  currentMemberId?: string;
  currentCohort?: string | null;
  members: RankingMember[];
  updatedAt?: string;
};

/** Same rule as the server and web: accuracy only counts from 20 answered questions. */
const MIN_QUESTIONS_FOR_ACCURACY = 20;
const fullName = (m: RankingMember) =>
  `${m.familyMiddleName ? `${m.familyMiddleName} ` : ""}${(m.name || "").replace(/_K\d+$/i, "")}`.trim() ||
  "Học viên";
const accuracyText = (m: RankingMember) =>
  (m.totalQuestions || 0) >= MIN_QUESTIONS_FOR_ACCURACY
    ? `${(m.accuracyRate || 0).toLocaleString("vi-VN")}% chính xác`
    : `Chưa đủ ${MIN_QUESTIONS_FOR_ACCURACY} câu để tính độ chính xác`;
const num = (n: number | undefined) => (n || 0).toLocaleString("vi-VN");
const MEDALS = ["#FFC72C", "#CBD5E1", "#F0B27A"] as const;

export default function Ranking() {
  const { user, ready } = useSession();
  const flags = useFeatureFlags();
  const [scope, setScope] = useState<Scope>("course");
  const allowed = !!user && !flags.loading && flags.allowed("ranking");
  const q = useQuery({
    queryKey: ["ranking", user?.id, scope],
    queryFn: () => api<LeaderboardResponse>("/leaderboard?scope=" + scope),
    enabled: allowed,
  });
  const members = useMemo(() => q.data?.members ?? [], [q.data]);
  const me = q.data?.currentMemberId || user?.id;
  const myIndex = members.findIndex((m) => m.id === me);
  const mine = myIndex >= 0 ? members[myIndex] : null;
  const topTen = members.slice(0, 10);
  const tenth = members[9];
  // Display hint only (same as web); XP itself always comes from the server.
  const xpToTopTen =
    myIndex >= 10 && mine && tenth ? Math.max(0, tenth.xp - mine.xp + 10) : 0;
  const noCohort = scope === "cohort" && !q.data?.currentCohort;

  if (!ready || !allowed)
    return (
      <Detail title="Bảng xếp hạng" auth>
        {!!user && !flags.loading && !flags.allowed("ranking") && (
          <Card>
            <Copy muted>Nội dung này chưa được mở cho tài khoản của bạn.</Copy>
          </Card>
        )}
      </Detail>
    );

  const header = (
    <View style={{ gap: 16, paddingBottom: 8 }}>
      <Chips
        items={[
          { value: "course", label: "Toàn khóa" },
          { value: "cohort", label: "Lớp của tôi" },
        ]}
        value={scope}
        onChange={setScope}
      />
      {q.isPending ? (
        <BoneyardSkeleton />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : members.length === 0 ? (
        <Card style={{ gap: 12 }}>
          <Title small>
            {noCohort
              ? "Bạn chưa được xếp vào lớp học nào"
              : "Chưa có dữ liệu xếp hạng"}
          </Title>
          <Copy muted>
            {noCohort
              ? "Chọn “Toàn khóa” để xem bảng xếp hạng chung, hoặc nhờ giáo viên xếp lớp cho bạn."
              : "Hãy hoàn thành các câu hỏi để xuất hiện trong bảng xếp hạng."}
          </Copy>
          {noCohort && (
            <Button title="Xem toàn khóa" onPress={() => setScope("course")} />
          )}
        </Card>
      ) : (
        <>
          <MyStanding
            rank={myIndex >= 0 ? myIndex + 1 : null}
            total={members.length}
            member={mine}
            xpToTopTen={xpToTopTen}
          />
          <Podium members={members.slice(0, 3)} me={me} />
          <Text style={st.section}>
            {members.length > 10
              ? `Top 10 trên ${members.length} học viên`
              : `${members.length} học viên`}
          </Text>
        </>
      )}
    </View>
  );

  const footer =
    !q.isPending && !q.error && members.length > 0 ? (
      <View style={{ gap: 12, paddingTop: 12 }}>
        {mine && myIndex >= 10 && (
          <>
            <View style={st.youDivider}>
              <Target color={colors.navy} size={16} />
              <Text style={st.youLabel}>
                Vị trí của bạn · Hạng #{myIndex + 1} / {members.length}
              </Text>
            </View>
            <MemberRow member={mine} rank={myIndex + 1} current />
          </>
        )}
        {members.length > 10 && (
          <Copy muted small>
            Bảng xếp hạng hiển thị Top 10 học viên dẫn đầu. Tiếp tục luyện tập
            để lên hạng nhé!
          </Copy>
        )}
        {!!q.data?.updatedAt && (
          <Copy muted small>
            Cập nhật lúc{" "}
            {new Date(q.data.updatedAt).toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Copy>
        )}
      </View>
    ) : undefined;

  return (
    <>
      <Stack.Screen options={{ title: "Bảng xếp hạng" }} />
      <FlatList
        data={q.isPending || q.error ? [] : topTen}
        keyExtractor={(m) => m.id}
        renderItem={({ item, index }) => (
          <MemberRow member={item} rank={index + 1} current={item.id === me} />
        )}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: 20,
          paddingBottom: 64,
          width: "100%",
          maxWidth: 800,
          alignSelf: "center",
        }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={() => void q.refetch()}
          />
        }
      />
    </>
  );
}

function Separator() {
  return <View style={{ height: 8 }} />;
}

function Avatar({ member, size }: { member: RankingMember; size: number }) {
  const [failed, setFailed] = useState(false);
  const uri = member.avatar ? mediaUrl(member.avatar, "image") : undefined;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tint.blue,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size }}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={[st.strong, { fontSize: size * 0.4 }]}>
          {fullName(member).slice(0, 1).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

function MyStanding({
  rank,
  total,
  member,
  xpToTopTen,
}: {
  rank: number | null;
  total: number;
  member: RankingMember | null;
  xpToTopTen: number;
}) {
  return (
    <View style={[st.card, { backgroundColor: colors.hero, gap: 6 }]}>
      <Text style={[st.small, { color: "#DDE5F2" }]}>Vị trí của bạn</Text>
      <Text style={[st.big, { color: "white" }]}>
        {rank ? `Hạng #${rank}` : "Chưa có hạng"}
        <Text style={[st.small, { color: "#DDE5F2" }]}>
          {rank ? ` / ${total}` : ""}
        </Text>
      </Text>
      <Text style={[st.body, { color: "white" }]}>
        {member
          ? `${num(member.xp)} XP · Chuỗi ${member.streakDays || 0} ngày`
          : "Hoàn thành câu hỏi để có tên trên bảng xếp hạng."}
      </Text>
      {xpToTopTen > 0 && (
        <Text style={[st.body, { color: colors.yellow }]}>
          Còn khoảng {num(xpToTopTen)} XP nữa để vào Top 10
        </Text>
      )}
    </View>
  );
}

function Podium({ members, me }: { members: RankingMember[]; me?: string }) {
  if (!members.length) return null;
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {members.map((m, i) => (
        <View
          key={m.id}
          accessible
          accessibilityLabel={`Hạng ${i + 1}: ${fullName(m)}, ${num(m.xp)} XP`}
          style={[
            st.card,
            {
              flex: 1,
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 8,
              borderWidth: m.id === me ? 2 : 0,
              borderColor: colors.navy,
            },
          ]}
        >
          {i === 0 ? (
            <Crown color={MEDALS[0]} size={22} />
          ) : (
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: MEDALS[i],
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={[st.strong, { fontSize: 12 }]}>{i + 1}</Text>
            </View>
          )}
          <Avatar member={m} size={44} />
          <Text numberOfLines={2} style={[st.strong, { textAlign: "center" }]}>
            {fullName(m)}
          </Text>
          <Text style={st.small}>{num(m.xp)} XP</Text>
        </View>
      ))}
    </View>
  );
}

function MemberRow({
  member,
  rank,
  current,
}: {
  member: RankingMember;
  rank: number;
  current: boolean;
}) {
  return (
    <View
      style={[
        st.card,
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          backgroundColor: current ? tint.yellowSoft : tint.card,
          borderWidth: current ? 1.5 : 0,
          borderColor: colors.yellow,
        },
      ]}
    >
      <Avatar member={member} size={40} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.strong} numberOfLines={1}>
          {`${rank}. ${fullName(member)}`}
          {current ? " · Bạn" : ""}
        </Text>
        <Text style={st.small} numberOfLines={2}>
          {[
            member.cohortCode ? `Khóa ${member.cohortCode}` : null,
            member.level ? `Cấp ${member.level}` : null,
            `${num(member.totalQuestions)} câu`,
            accuracyText(member),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Text style={st.strong}>{num(member.xp)} XP</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Flame color={colors.red} size={13} />
          <Text style={st.small}>{member.streakDays || 0} ngày</Text>
        </View>
      </View>
    </View>
  );
}

const st = {
  card: {
    padding: 14,
    borderRadius: radius.lg,
    borderCurve: "continuous" as const,
    backgroundColor: tint.card,
  },
  section: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.navy,
    marginTop: 4,
  },
  strong: { fontFamily: fonts.medium, fontSize: 15, color: colors.navy },
  body: { fontFamily: fonts.regular, fontSize: 15, color: colors.navy },
  small: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  big: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34 },
  youDivider: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    borderTopWidth: 1,
    borderStyle: "dashed" as const,
    borderColor: colors.line,
    paddingTop: 12,
  },
  youLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.navy },
};
