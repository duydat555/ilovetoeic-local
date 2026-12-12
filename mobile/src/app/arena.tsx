import React, { useCallback, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Headphones, LockKeyhole, Minus, Plus, Zap } from "lucide-react-native";
import {
  Detail,
  LoadState,
  Chips,
  Field,
  CardList,
  Row,
} from "../components/detail";
import { PressableScale as Pressable } from "../components/motion";
import { ActionButton, ActionRow } from "../components/actions";
import { Card, Copy, Title, Button } from "../components/ui";
import { Notice } from "../components/auth";
import { tint } from "../components/dash";
import {
  ARENA_MODE_LABELS,
  MAX_WAGER,
  MIN_WAGER,
  arenaApi,
  canAffordWager,
  normalizeJoinCode,
  type ArenaMode,
  type ArenaMatch,
} from "../services/arena";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
import { colors, fonts, radius } from "../core/theme";

const format = (n: number) => n.toLocaleString("vi-VN");
const plainName = (name: string | null | undefined) =>
  (name || "Học viên").replace(/_K\d+$/i, "");
const dateText = (value: string | number) =>
  new Date(
    typeof value === "number"
      ? value * 1000
      : /[zZ]|[+-]\d\d:?\d\d$/.test(value)
        ? value
        : `${value}Z`,
  ).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export default function Arena() {
  const { user } = useSession();
  const [mode, setMode] = useState<ArenaMode>("speed");
  const [wager, setWager] = useState(20);
  const [wagerText, setWagerText] = useState("20");
  const [code, setCode] = useState("");
  const [tab, setTab] = useState("lobby");
  const lobby = useQuery({
    queryKey: ["arena-lobby", user?.id],
    queryFn: arenaApi.lobby,
    enabled: !!user,
  });
  const history = useQuery({
    queryKey: ["arena-history", user?.id],
    queryFn: arenaApi.history,
    enabled: !!user && tab === "history",
  });
  const leaders = useQuery({
    queryKey: ["arena-leaders", user?.id],
    queryFn: arenaApi.leaders,
    enabled: !!user && tab === "leaders",
  });
  const transactions = useQuery({
    queryKey: ["arena-transactions", user?.id],
    queryFn: arenaApi.transactions,
    enabled: !!user && tab === "transactions",
  });
  // Coming back from a match: balance, stats and the active room may have changed.
  const refetchLobby = lobby.refetch;
  useFocusEffect(
    useCallback(() => {
      if (user) void refetchLobby();
    }, [user, refetchLobby]),
  );
  const go = (m: ArenaMatch) =>
    router.push({ pathname: "/arena-match", params: { id: m.id } });
  const action = useMutation({
    mutationFn: (kind: "room" | "quick" | "join") =>
      kind === "join"
        ? arenaApi.join(code)
        : arenaApi.create(mode, wager, kind === "quick"),
    onSuccess: (m) => {
      void lobby.refetch();
      go(m);
    },
  });
  const setWagerValue = (n: number) => {
    setWager(n);
    setWagerText(String(n));
  };
  const balance = lobby.data?.balance;
  const affordable = canAffordWager(wager, balance);
  const nextTier = lobby.data?.ranks.find((r) => r.wager > (balance ?? 0));

  return (
    <Detail title="Thách đấu" auth>
      <Chips
        items={[
          { value: "lobby", label: "Phòng chơi" },
          { value: "history", label: "Lịch sử" },
          { value: "leaders", label: "Xếp hạng" },
          { value: "transactions", label: "Biến động XP" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "lobby" ? (
        <LoadState query={lobby}>
          {lobby.data && (
            <>
              <Card color={colors.hero} style={{ gap: 4 }}>
                <Text style={[st.small, { color: "#DDE5F2" }]}>
                  XP có thể cược
                </Text>
                <Text style={[st.big, { color: "white" }]}>
                  {format(lobby.data.balance)} XP
                </Text>
                <Text style={[st.small, { color: "#DDE5F2" }]}>
                  {lobby.data.stats.wins} thắng · {lobby.data.stats.losses} thua
                  · {lobby.data.stats.draws} hòa
                </Text>
              </Card>
              {lobby.data.active && (
                <Button
                  title={`Trở lại phòng ${lobby.data.active.code}`}
                  yellow
                  onPress={() => go(lobby.data.active!)}
                />
              )}
              <Title small>Chọn chế độ</Title>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {lobby.data.modes.map((m) => {
                  const selected = mode === m.id;
                  const Icon = m.id === "listening" ? Headphones : Zap;
                  return (
                    <Pressable
                      key={m.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setMode(m.id)}
                      style={[
                        st.option,
                        { flex: 1, alignItems: "flex-start" },
                        selected && st.optionOn,
                      ]}
                    >
                      <Icon color={colors.navy} size={20} />
                      <View style={{ flex: 1 }}>
                        <Text style={st.strong}>
                          {ARENA_MODE_LABELS[m.id] ?? m.name}
                        </Text>
                        <Text style={st.small}>
                          {m.rounds} vòng · {m.seconds} giây mỗi vòng
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              <Title small>Chọn mức cược</Title>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {lobby.data.ranks.map((r) => {
                  const locked = r.wager > lobby.data.balance;
                  const selected = wager === r.wager;
                  return (
                    <Pressable
                      key={r.wager}
                      accessibilityRole="button"
                      accessibilityLabel={`${r.name} ${r.wager} XP${locked ? ", chưa đủ XP" : ""}`}
                      accessibilityState={{ selected, disabled: locked }}
                      disabled={locked}
                      onPress={() => setWagerValue(r.wager)}
                      style={[
                        st.option,
                        {
                          flex: 1,
                          flexDirection: "column",
                          alignItems: "flex-start",
                        },
                        selected && st.optionOn,
                        locked && { opacity: 0.5 },
                      ]}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Text style={st.strong}>{r.name}</Text>
                        {locked && (
                          <LockKeyhole color={colors.muted} size={14} />
                        )}
                      </View>
                      <Text style={st.small}>{format(r.wager)} XP</Text>
                    </Pressable>
                  );
                })}
              </View>
              <View
                style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
              >
                <StepButton
                  label="Giảm mức cược"
                  icon="minus"
                  disabled={wager <= MIN_WAGER}
                  onPress={() =>
                    setWagerValue(Math.max(MIN_WAGER, (wager || 0) - 10))
                  }
                />
                <TextInput
                  accessibilityLabel="Mức cược XP"
                  value={wagerText}
                  keyboardType="number-pad"
                  maxLength={4}
                  onChangeText={(t) => {
                    const digits = t.replace(/\D/g, "");
                    setWagerText(digits);
                    setWager(digits ? Number(digits) : 0);
                  }}
                  style={st.input}
                />
                <StepButton
                  label="Tăng mức cược"
                  icon="plus"
                  disabled={wager >= MAX_WAGER}
                  onPress={() =>
                    setWagerValue(Math.min(MAX_WAGER, (wager || 0) + 10))
                  }
                />
              </View>
              <Copy muted small>
                Thắng +{format(Math.floor((wager * 70) / 100))} XP · Thua −
                {format(wager)} XP · Hòa hoặc hủy trước trận được hoàn lại.
              </Copy>
              {!affordable && (
                <Notice tone="error">
                  {wager > lobby.data.balance &&
                  wager >= MIN_WAGER &&
                  wager <= MAX_WAGER
                    ? `Cần thêm ${format(wager - lobby.data.balance)} XP để cược mức này.`
                    : "Chọn mức cược từ 10 đến 1.000 XP."}
                </Notice>
              )}
              {action.error && (
                <Notice tone="error">{errorMessage(action.error)}</Notice>
              )}
              <ActionRow>
                <ActionButton
                  title="Ghép trận nhanh"
                  variant="primary"
                  icon={Zap}
                  style={{ flex: 1 }}
                  disabled={action.isPending || !affordable}
                  onPress={() => action.mutate("quick")}
                />
                <ActionButton
                  title="Tạo phòng"
                  style={{ flex: 1 }}
                  disabled={action.isPending || !affordable}
                  onPress={() =>
                    Alert.alert(
                      "Tạo phòng thách đấu?",
                      `${ARENA_MODE_LABELS[mode]} · Cược ${format(wager)} XP. XP được tạm giữ khi tạo phòng; mời bạn bè bằng mã 6 ký tự.`,
                      [
                        { text: "Để sau", style: "cancel" },
                        {
                          text: "Tạo phòng",
                          onPress: () => action.mutate("room"),
                        },
                      ],
                    )
                  }
                />
              </ActionRow>
              <View
                style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}
              >
                <Field
                  compact
                  containerStyle={{ flex: 1 }}
                  label="Mã phòng"
                  placeholder="VD: AB3XYZ"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={6}
                  value={code}
                  onChangeText={(t) => setCode(normalizeJoinCode(t))}
                />
                <ActionButton
                  title="Vào phòng"
                  variant="primary"
                  style={{ minHeight: 46 }}
                  disabled={action.isPending || code.length !== 6}
                  onPress={() => action.mutate("join")}
                />
              </View>
              {nextTier && (
                <Copy muted small>
                  Mở mức cược {nextTier.name}: {format(lobby.data.balance)} /{" "}
                  {format(nextTier.wager)} XP
                </Copy>
              )}
            </>
          )}
        </LoadState>
      ) : tab === "history" ? (
        <LoadState
          query={history}
          empty={!history.data?.length}
          emptyText="Chưa có trận đấu. Lịch sử sẽ xuất hiện sau trận đầu tiên."
        >
          <CardList>
            {history.data?.map((m) => (
              <Row
                key={m.id}
                title={`${
                  m.status === "cancelled"
                    ? "Đã hủy"
                    : m.winner_id === user?.id
                      ? "Chiến thắng"
                      : m.winner_id
                        ? "Thất bại"
                        : "Hòa"
                } · ${m.opponent ? plainName(m.opponent) : "Phòng chờ"}`}
                subtitle={`${ARENA_MODE_LABELS[m.mode] ?? m.mode} · ${m.score ?? 0} điểm · ${dateText(m.finished_at)}`}
                right={`${m.xp_delta >= 0 ? "+" : ""}${m.xp_delta} XP`}
              />
            ))}
          </CardList>
        </LoadState>
      ) : tab === "leaders" ? (
        <LoadState
          query={leaders}
          empty={!leaders.data?.length}
          emptyText="Ngôi vương đang chờ bạn. Hoàn thành trận đầu tiên để có tên trên bảng."
        >
          <CardList>
            {leaders.data?.map((l, i) => (
              <Row
                key={l.user_id}
                title={`${i + 1}. ${plainName(l.name)}`}
                subtitle={`${l.wins} thắng · ${l.losses} thua · ${l.draws} hòa`}
                right={`+${format(l.earned_xp)} XP`}
              />
            ))}
          </CardList>
        </LoadState>
      ) : (
        <LoadState
          query={transactions}
          empty={!transactions.data?.length}
          emptyText="Chưa có biến động XP từ thách đấu."
        >
          <CardList>
            {transactions.data?.map((t) => (
              <Row
                key={t.id}
                title={
                  t.xp_amount < 0
                    ? "Tạm giữ XP cược"
                    : t.xp_amount === 0
                      ? "Kết thúc trận"
                      : "Hoàn cược / Nhận thưởng"
                }
                subtitle={dateText(t.created_at)}
                right={`${t.xp_amount >= 0 ? "+" : ""}${t.xp_amount} XP`}
              />
            ))}
          </CardList>
        </LoadState>
      )}
    </Detail>
  );
}

function StepButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: "minus" | "plus";
  disabled: boolean;
  onPress: () => void;
}) {
  const Icon = icon === "minus" ? Minus : Plus;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 48,
        height: 48,
        borderRadius: radius.md,
        backgroundColor: tint.blue,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Icon color={colors.navy} size={20} />
    </Pressable>
  );
}

const st = {
  option: {
    minHeight: 56,
    padding: 12,
    gap: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: tint.card,
  },
  optionOn: { borderColor: colors.navy, backgroundColor: tint.yellowSoft },
  strong: { fontFamily: fonts.medium, fontSize: 15, color: colors.navy },
  small: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  big: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34 },
  input: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "white",
    textAlign: "center" as const,
    fontFamily: fonts.medium,
    fontSize: 17,
    color: colors.navy,
  },
};
