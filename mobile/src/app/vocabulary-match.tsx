import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Detail, LoadState } from "../components/detail";
import { StatTile } from "../components/sheet-ui";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { PressableScale } from "../components/motion";
import { Card, Copy, Title } from "../components/ui";
import { colors, fonts, radius } from "../core/theme";
import { useSession } from "../core/session";
import { getWords, type SavedWord } from "../services/vocabulary";
import { getTopics, topicWords } from "../services/vocabulary-topics";
import {
  systemDeck,
  systemVocabularyService,
} from "../services/systemVocabulary";
import {
  MATCH_MIN_WORDS,
  MATCH_PAIRS,
  clearMismatch,
  formatClock,
  initMatch,
  pickTile,
  type MatchState,
  type MatchTile,
} from "../features/vocabulary-games";

/** Tile-matching game: pair each English word with its Vietnamese meaning. No XP. */
export default function VocabularyMatch() {
  const p = useLocalSearchParams<{
    topicId?: string;
    systemTopicId?: string;
  }>();
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user,
  });
  const topics = useQuery({
    queryKey: ["vocabulary-topics", user?.id],
    queryFn: getTopics,
    enabled: !!user && !!p.topicId && !p.systemTopicId,
  });
  const system = useQuery({
    queryKey: ["topic-words", p.systemTopicId],
    queryFn: () => systemVocabularyService.getTopicWords(p.systemTopicId!),
    enabled: !!user && !!p.systemTopicId,
  });
  const topic = topics.data?.find((t) => t.id === p.topicId);
  const pool = p.systemTopicId
    ? systemDeck(system.data?.words ?? [])
    : p.topicId
      ? topic
        ? topicWords(topic, q.data ?? [])
        : []
      : (q.data ?? []);
  const game = (
    <MatchGame
      key={`${user?.id}-${p.topicId}-${p.systemTopicId}`}
      pool={pool}
    />
  );
  return (
    <Detail title="Ghép từ" auth>
      <LoadState query={q}>
        {p.systemTopicId ? (
          <LoadState query={system}>{system.data && game}</LoadState>
        ) : p.topicId ? (
          <LoadState query={topics} empty={topics.isSuccess && !topic}>
            {topic && game}
          </LoadState>
        ) : (
          game
        )}
      </LoadState>
    </Detail>
  );
}

export function MatchGame({ pool }: { pool: SavedWord[] }) {
  const [state, setState] = useState<MatchState | null>(() => initMatch(pool));
  const [seconds, setSeconds] = useState(0);
  const running = !!state && !state.won;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const mismatch = state?.mismatch;
  useEffect(() => {
    if (!mismatch) return;
    const timer = setTimeout(
      () => setState((s) => (s ? clearMismatch(s) : s)),
      700,
    );
    return () => clearTimeout(timer);
  }, [mismatch]);
  const restart = () => {
    setState(initMatch(pool));
    setSeconds(0);
  };
  if (!state)
    return (
      <Card>
        <Copy muted>
          Cần ít nhất {MATCH_MIN_WORDS} từ có nghĩa khác nhau để chơi Ghép từ.
          Hãy thêm từ vào sổ tay rồi quay lại.
        </Copy>
      </Card>
    );
  const pairs = state.tiles.length / 2;
  return (
    <>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <StatTile label="Thời gian" value={formatClock(seconds)} />
        <StatTile label="Đã ghép" value={`${state.matched.length}/${pairs}`} />
        <StatTile label="Chuỗi đúng" value={String(state.combo)} />
      </View>
      {state.won ? (
        <Card style={{ gap: 12 }}>
          <Title small>Bạn đã ghép xong {pairs} cặp!</Title>
          <Copy>
            Thời gian {formatClock(seconds)} · {state.mistakes} lần ghép sai ·
            chuỗi đúng dài nhất {state.bestCombo}
          </Copy>
          <Copy small muted>
            Trò chơi này không cộng XP và không đổi trạng thái đã nhớ.
          </Copy>
        </Card>
      ) : (
        <Copy muted>
          Chọn một từ tiếng Anh và nghĩa tiếng Việt tương ứng ({MATCH_PAIRS}{" "}
          cặp).
        </Copy>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {state.tiles.map((tile) => (
          <Tile
            key={tile.id}
            tile={tile}
            matched={state.matched.includes(tile.wordId)}
            selected={state.first === tile.id}
            wrong={!!state.mismatch?.includes(tile.id)}
            onPress={() =>
              setState((s) => (s ? pickTile(s, tile.id).state : s))
            }
          />
        ))}
      </View>
      <PrimaryButton
        title={state.won ? "Chơi lại" : "Xáo trộn lại"}
        onPress={restart}
      />
      <TextButton
        title="Quay lại"
        onPress={() =>
          router.canGoBack()
            ? router.back()
            : router.replace("/vocabulary-study")
        }
      />
    </>
  );
}

function Tile({
  tile,
  matched,
  selected,
  wrong,
  onPress,
}: {
  tile: MatchTile;
  matched: boolean;
  selected: boolean;
  wrong: boolean;
  onPress: () => void;
}) {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const scale = useSharedValue(1);
  useEffect(() => {
    if (reduce || !wrong) return;
    x.set(
      withSequence(
        withTiming(-6, { duration: 60 }),
        withTiming(6, { duration: 90 }),
        withTiming(0, { duration: 60 }),
      ),
    );
  }, [wrong, reduce, x]);
  useEffect(() => {
    if (reduce || !matched) return;
    scale.set(
      withSequence(
        withTiming(1.06, { duration: 120 }),
        withSpring(1, { damping: 14, stiffness: 220 }),
      ),
    );
  }, [matched, reduce, scale]);
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { scale: scale.get() }],
  }));
  const tone = matched
    ? { bg: colors.softGreen, border: colors.green }
    : wrong
      ? { bg: colors.softRed, border: colors.red }
      : selected
        ? { bg: colors.softYellow, border: colors.yellow }
        : { bg: colors.canvas, border: colors.border };
  return (
    <Animated.View style={[{ flexBasis: "47%", flexGrow: 1 }, animated]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={tile.text}
        accessibilityState={{ selected, disabled: matched }}
        disabled={matched}
        onPress={onPress}
        style={{
          minHeight: 72,
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderRadius: radius.md,
          borderCurve: "continuous",
          borderWidth: 1.5,
          backgroundColor: tone.bg,
          borderColor: tone.border,
          alignItems: "center",
          justifyContent: "center",
          opacity: matched ? 0.6 : 1,
        }}
      >
        <Text
          style={{
            fontFamily: tile.kind === "word" ? fonts.bold : fonts.medium,
            fontSize: 16,
            lineHeight: 21,
            textAlign: "center",
            color: colors.navy,
          }}
        >
          {tile.text}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}
