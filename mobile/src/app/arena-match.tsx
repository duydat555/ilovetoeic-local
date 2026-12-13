import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Share, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useFocusEffect, router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Timer, Trophy, UsersRound } from "lucide-react-native";
import { ActionButton } from "../components/actions";
import { Detail } from "../components/detail";
import { PressableScale as Pressable } from "../components/motion";
import {
  BoneyardSkeleton,
  Button,
  Card,
  Copy,
  ErrorState,
  Title,
} from "../components/ui";
import { Notice } from "../components/auth";
import { tint } from "../components/dash";
import { QuestionAudio } from "../components/question-media";
import {
  ARENA_MODE_LABELS,
  ARENA_MODE_SECONDS,
  arenaApi,
  arenaClock,
  arenaPollDelay,
  isTerminal,
  type ArenaMatch as Match,
} from "../services/arena";
import { errorMessage, mediaUrl } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts, radius } from "../core/theme";

const plainName = (name: string | null | undefined) =>
  (name || "Học viên").replace(/_K\d+$/i, "");
const LETTERS = "ABCD";

export default function ArenaMatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, refresh } = useSession();
  const queryClient = useQueryClient();
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const lobby = useQuery({
    queryKey: ["arena-lobby", user?.id],
    queryFn: arenaApi.lobby,
    enabled: false,
  });
  const [match, setMatch] = useState<Match | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [answer, setAnswer] = useState("");
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(0);
  const matchRef = useRef<Match | null>(null);
  const busyRef = useRef(false);

  const accept = useCallback((next: Match) => {
    offset.current = next.serverTime * 1000 - Date.now();
    const prev = matchRef.current;
    // A new round starts with an empty answer.
    if (prev && (prev.id !== next.id || prev.round !== next.round))
      setAnswer("");
    matchRef.current = next;
    setMatch(next);
    setNow(Date.now() + offset.current);
    setReconnecting(false);
    setLoadError(null);
  }, []);

  // Polling (the arena has no live connection): 1 s while playing, 2.5 s otherwise,
  // exponential back-off up to 15 s after errors. Stops once the match is over.
  useEffect(() => {
    if (!id || !user || !focused) return;
    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const current = matchRef.current;
      if (current && isTerminal(current)) return;
      if (busyRef.current || AppState.currentState === "background") {
        timer = setTimeout(tick, 1000);
        return;
      }
      try {
        const next = await arenaApi.state(id);
        if (stopped) return;
        failures = 0;
        accept(next);
      } catch (e) {
        if (stopped) return;
        failures += 1;
        if (matchRef.current) setReconnecting(true);
        else setLoadError(e);
      }
      if (stopped) return;
      const latest = matchRef.current;
      if (latest && isTerminal(latest)) return;
      timer = setTimeout(tick, arenaPollDelay(failures, latest?.status));
    };
    timer = setTimeout(tick, matchRef.current ? 800 : 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id, user, focused, reload, accept]);

  // Local clock aligned with the server clock for the countdowns.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset.current), 200);
    return () => clearInterval(t);
  }, []);

  // Match over: refresh the lobby, histories and the learner's XP.
  const finished = !!match && isTerminal(match);
  useEffect(() => {
    if (!finished) return;
    for (const key of [
      "arena-lobby",
      "arena-history",
      "arena-leaders",
      "arena-transactions",
      "level",
      "xp-history",
    ])
      void queryClient.invalidateQueries({ queryKey: [key] });
    void refresh?.()?.catch?.(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const run = async (work: () => Promise<Match>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError("");
    try {
      accept(await work());
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const leave = (m: Match) =>
    run(async () => {
      const next = await arenaApi.action(m.id, "leave");
      void queryClient.invalidateQueries({ queryKey: ["arena-lobby"] });
      if (m.status !== "playing") router.back();
      return next;
    });

  const own = match?.players.find((p) => p.id === user?.id);
  const roundSeconds =
    lobby.data?.modes.find((m) => m.id === match?.mode)?.seconds ??
    (match ? ARENA_MODE_SECONDS[match.mode] : 15);
  const clock = match
    ? arenaClock(match, now, roundSeconds)
    : { seconds: 0, countdown: 0, expiresIn: 0 };
  const playing = match?.status === "playing";
  const locked =
    busy ||
    !!match?.submitted ||
    !!match?.feedback ||
    clock.countdown > 0 ||
    clock.seconds === 0;
  const opponentOffline =
    !!match &&
    !isTerminal(match) &&
    match.players.some((p) => p.id !== user?.id && !p.online);

  return (
    <Detail title="Phòng thách đấu" auth>
      {!match ? (
        loadError ? (
          <ErrorState
            error={loadError}
            onRetry={() => {
              setLoadError(null);
              setReload((n) => n + 1);
            }}
          />
        ) : (
          <BoneyardSkeleton />
        )
      ) : (
        <>
          {reconnecting && (
            <Notice tone="info">
              Đang kết nối lại… Trận đấu và XP vẫn được lưu.
            </Notice>
          )}
          {opponentOffline && (
            <Notice tone="info">
              Đối thủ đang mất kết nối và có thể quay lại. Thời gian trận đấu
              vẫn tiếp tục.
            </Notice>
          )}
          {!!actionError && <Notice tone="error">{actionError}</Notice>}

          {!playing && !finished && (
            <Card style={{ gap: 14 }}>
              <Title small>
                {match.status === "searching"
                  ? "Đang tìm đối thủ"
                  : "Phòng chờ"}
              </Title>
              <Copy muted>
                {ARENA_MODE_LABELS[match.mode]} · Cược {match.wager} XP
              </Copy>
              <View style={st.codeBox}>
                <Text style={st.small}>Mã phòng</Text>
                <Text selectable style={st.code}>
                  {match.code}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    void Share.share({
                      message: `Vào phòng thách đấu ilovetoeic với mã ${match.code}`,
                    }).catch(() => undefined)
                  }
                  style={st.linkButton}
                >
                  <Text style={st.strong}>Chia sẻ mã</Text>
                </Pressable>
              </View>
              {match.players.map((p) => (
                <PlayerLine
                  key={p.id}
                  name={`${plainName(p.name)}${p.id === user?.id ? " (Bạn)" : ""}`}
                  detail={`${p.ready ? "Đã sẵn sàng" : "Đang chuẩn bị"}${p.id === match.hostId ? " · Chủ phòng" : ""}`}
                />
              ))}
              {match.players.length < 2 && (
                <View style={st.player}>
                  <UsersRound color={colors.muted} size={22} />
                  <Copy muted>Chờ người chơi · Chia sẻ mã để mời bạn bè</Copy>
                </View>
              )}
              <Copy muted small>
                Phòng hết hạn sau {clock.expiresIn} giây
              </Copy>
              <Button
                title={own?.ready ? "Đã sẵn sàng" : "Sẵn sàng"}
                disabled={busy || !!own?.ready || match.status === "searching"}
                onPress={() =>
                  void run(() => arenaApi.action(match.id, "ready"))
                }
              />
              {match.hostId === user?.id && (
                <Button
                  title="Bắt đầu trận"
                  secondary
                  disabled={
                    busy ||
                    match.players.length !== 2 ||
                    !match.players.every((p) => p.ready)
                  }
                  onPress={() =>
                    void run(() => arenaApi.action(match.id, "start"))
                  }
                />
              )}
              <Button
                title={
                  match.status === "searching" ? "Hủy tìm trận" : "Rời phòng"
                }
                secondary
                disabled={busy}
                onPress={() => void leave(match)}
              />
            </Card>
          )}

          {playing && (
            <>
              <View style={st.topRow}>
                <Copy muted>
                  {ARENA_MODE_LABELS[match.mode]} · Vòng {match.round}/
                  {match.rounds}
                </Copy>
                <View
                  accessibilityLiveRegion="polite"
                  style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                >
                  <Timer color={colors.navy} size={18} />
                  <Text style={st.strong}>
                    {clock.countdown > 0
                      ? `Bắt đầu sau ${clock.countdown} giây`
                      : `${clock.seconds} giây`}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {match.players.map((p) => (
                  <View key={p.id} style={[st.score, { flex: 1 }]}>
                    <Text style={st.strong} numberOfLines={1}>
                      {plainName(p.name)}
                      {p.id === user?.id ? " (Bạn)" : ""}
                    </Text>
                    <Text style={st.small}>
                      {p.answered ? "Đã trả lời" : "Đang suy nghĩ"}
                    </Text>
                    <Text style={st.big}>{p.score ?? "…"}</Text>
                  </View>
                ))}
              </View>
              {match.question && (
                <Card style={{ gap: 14 }}>
                  <Title small>{match.question.prompt}</Title>
                  {!!match.question.audio && (
                    <QuestionAudio
                      key={`${match.id}-${match.round}`}
                      uri={mediaUrl(match.question.audio)!}
                      start={match.question.audioStart}
                      end={match.question.audioEnd ?? undefined}
                    />
                  )}
                  {match.question.options.length > 0 ? (
                    match.question.options.map((option, i) => {
                      const letter = LETTERS[i];
                      const correct = match.feedback?.answer === letter;
                      return (
                        <Pressable
                          key={letter}
                          accessibilityRole="button"
                          accessibilityLabel={`${letter}. ${option}`}
                          accessibilityState={{
                            disabled: locked,
                            selected: answer === letter,
                          }}
                          disabled={locked}
                          onPress={() => {
                            setAnswer(letter);
                            void run(() =>
                              arenaApi.answer(match.id, match.round, letter),
                            );
                          }}
                          style={[
                            st.choice,
                            answer === letter && {
                              borderColor: colors.navy,
                            },
                            correct && {
                              backgroundColor: colors.softGreen,
                              borderColor: colors.green,
                            },
                            locked && !correct && { opacity: 0.6 },
                          ]}
                        >
                          <Text style={st.strong}>{letter}</Text>
                          <Text style={[st.body, { flex: 1 }]}>{option}</Text>
                        </Pressable>
                      );
                    })
                  ) : (
                    <View style={{ gap: 10 }}>
                      <Text style={st.small}>Từ còn thiếu</Text>
                      <TextInput
                        accessibilityLabel="Từ còn thiếu"
                        value={answer}
                        onChangeText={setAnswer}
                        maxLength={160}
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!match.submitted && clock.countdown === 0}
                        returnKeyType="send"
                        onSubmitEditing={() => {
                          if (!locked && answer.trim())
                            void run(() =>
                              arenaApi.answer(
                                match.id,
                                match.round,
                                answer.trim(),
                              ),
                            );
                        }}
                        style={st.input}
                      />
                      <Button
                        title="Gửi đáp án"
                        disabled={locked || !answer.trim()}
                        onPress={() =>
                          void run(() =>
                            arenaApi.answer(
                              match.id,
                              match.round,
                              answer.trim(),
                            ),
                          )
                        }
                      />
                    </View>
                  )}
                </Card>
              )}
              <View accessibilityLiveRegion="polite">
                {match.feedback ? (
                  <Notice tone={match.feedback.correct ? "info" : "error"}>
                    {match.feedback.correct ? "Chính xác!" : "Chưa chính xác."}{" "}
                    Đáp án: {match.feedback.answer}
                  </Notice>
                ) : match.submitted ? (
                  <Copy muted>Đã nhận câu trả lời. Đang chờ đối thủ…</Copy>
                ) : clock.countdown === 0 && clock.seconds === 0 ? (
                  <Copy muted>Hết giờ. Đang chuyển vòng…</Copy>
                ) : (
                  <Copy muted>
                    Đúng: 100 điểm + tối đa 50 điểm theo tốc độ trả lời.
                  </Copy>
                )}
              </View>
              <ActionButton
                title="Rời trận"
                icon={LogOut}
                variant="danger"
                disabled={busy}
                onPress={() =>
                  Alert.alert(
                    "Rời trận đấu?",
                    `Rời khi trận đã bắt đầu được tính là thua và mất ${match.wager} XP.`,
                    [
                      { text: "Tiếp tục chơi", style: "cancel" },
                      {
                        text: "Rời trận",
                        style: "destructive",
                        onPress: () => void leave(match),
                      },
                    ],
                  )
                }
              />
            </>
          )}

          {finished && (
            <Card style={{ gap: 12, alignItems: "center" }}>
              <Trophy color={colors.yellow} size={48} />
              <Title small>
                {match.status === "cancelled"
                  ? "Đã hủy phòng"
                  : !match.winnerId
                    ? "Trận đấu hòa"
                    : match.winnerId === user?.id
                      ? "Bạn đã chiến thắng!"
                      : "Hẹn bạn ở trận tiếp theo"}
              </Title>
              <Copy muted>
                {match.status === "cancelled"
                  ? "XP cược đã được hoàn lại."
                  : `${ARENA_MODE_LABELS[match.mode]} · ${match.rounds} vòng`}
              </Copy>
              <Text style={st.big}>
                {(own?.xpDelta ?? 0) >= 0 ? "+" : ""}
                {own?.xpDelta ?? 0} XP
              </Text>
              {match.players.map((p) => (
                <PlayerLine
                  key={p.id}
                  name={plainName(p.name)}
                  detail={`${p.score ?? 0} điểm`}
                />
              ))}
              <Button title="Chơi tiếp" onPress={() => router.back()} />
            </Card>
          )}
        </>
      )}
    </Detail>
  );
}

function PlayerLine({ name, detail }: { name: string; detail: string }) {
  return (
    <View style={st.player}>
      <View style={st.initial}>
        <Text style={st.strong}>{name.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.strong}>{name}</Text>
        <Text style={st.small}>{detail}</Text>
      </View>
    </View>
  );
}

const st = {
  strong: { fontFamily: fonts.medium, fontSize: 15, color: colors.navy },
  body: { fontFamily: fonts.regular, fontSize: 16, color: colors.navy },
  small: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  big: { fontFamily: fonts.bold, fontSize: 26, color: colors.navy },
  code: {
    fontFamily: fonts.bold,
    fontSize: 30,
    letterSpacing: 4,
    color: colors.navy,
  },
  codeBox: {
    alignItems: "center" as const,
    gap: 4,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: tint.yellowSoft,
  },
  linkButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: "center" as const,
  },
  player: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
  },
  initial: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tint.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  topRow: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  score: {
    padding: 12,
    gap: 2,
    borderRadius: radius.md,
    backgroundColor: tint.card,
  },
  choice: {
    minHeight: 52,
    padding: 12,
    gap: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: "white",
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "white",
    fontFamily: fonts.regular,
    fontSize: 17,
    color: colors.navy,
  },
};
