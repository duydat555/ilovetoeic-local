import React, { useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Detail, Field, LoadState } from "../components/detail";
import { PickRow, Segmented, StatTile } from "../components/sheet-ui";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { Card, Title, Copy } from "../components/ui";
import { PressableScale } from "../components/motion";
import { colors, fonts, radius } from "../core/theme";
import {
  getWords,
  markWord,
  updateNotebookCache,
  type SavedWord,
} from "../services/vocabulary";
import {
  systemDeck,
  systemVocabularyService,
} from "../services/systemVocabulary";
import {
  SPEECH_ERROR,
  playPronunciation,
  stopPronunciation,
  useAccent,
} from "../services/pronunciation";
import { getTopics, topicWords } from "../services/vocabulary-topics";
import {
  normalizeAnswer,
  meaningChoices,
  type StudyMode,
} from "../features/vocabulary-study";
import {
  buildRound,
  guessCountsAsRemembered,
  guessMask,
  isScrambleSolved,
  lettersOf,
  maxHints,
  prepareModeDeck,
  type LetterTile,
  type Round,
} from "../features/vocabulary-games";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
const TITLES: Record<string, string> = {
  meaning: "Chọn nghĩa",
  typing: "Nhớ mặt chữ",
  listening: "Nghe – viết",
  recall: "Chọn từ tiếng Anh",
  scramble: "Sắp xếp chữ cái",
  fill: "Điền khuyết",
  cloze: "Điền vào câu",
  guess: "Đoán từ",
};
const HEADINGS: Record<string, string> = {
  meaning: "CHỌN NGHĨA PHÙ HỢP",
  listening: "NGHE RỒI GÕ LẠI TỪ",
  recall: "CHỌN TỪ TIẾNG ANH ĐÚNG",
  scramble: "SẮP XẾP CÁC CHỮ CÁI",
  fill: "ĐIỀN CÁC CHỮ CÒN THIẾU",
  cloze: "ĐIỀN TỪ VÀO CHỖ TRỐNG",
  guess: "ĐOÁN TỪ TIẾNG ANH",
};
const CHOICE_MODES = new Set(["meaning", "recall", "cloze"]);
export default function VocabularyQuiz() {
  const p = useLocalSearchParams<{
    topicId?: string;
    systemTopicId?: string;
    mode?: string;
    count?: string;
    reviewOnly?: string;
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
  const scope = { topicId: p.topicId, systemTopicId: p.systemTopicId };
  return (
    <Detail title={TITLES[p.mode || ""] || "Nhớ mặt chữ"} auth>
      <LoadState
        query={{
          isPending: q.isPending,
          error: q.data ? null : q.error,
          refetch: q.refetch,
        }}
      >
        {p.systemTopicId ? (
          <LoadState query={system}>
            {q.data && system.data && (
              <Quiz
                key={`${user?.id}-s-${p.systemTopicId}-${p.mode}`}
                pool={pool}
                notebook={q.data}
                mode={p.mode}
                count={Number(p.count) || 0}
                reviewOnly={p.reviewOnly === "1"}
                scope={scope}
              />
            )}
          </LoadState>
        ) : p.topicId ? (
          <LoadState query={topics} empty={topics.isSuccess && !topic}>
            {q.data && topic && (
              <Quiz
                key={`${user?.id}-${p.topicId}-${p.mode}`}
                pool={pool}
                notebook={q.data}
                mode={p.mode}
                count={Number(p.count) || 0}
                reviewOnly={p.reviewOnly === "1"}
                scope={scope}
              />
            )}
          </LoadState>
        ) : (
          q.data && (
            <Quiz
              key={user?.id}
              pool={pool}
              notebook={q.data}
              mode={p.mode}
              count={Number(p.count) || 0}
              reviewOnly={p.reviewOnly === "1"}
              scope={scope}
            />
          )
        )}
      </LoadState>
    </Detail>
  );
}
export function Quiz({
  pool,
  notebook,
  mode,
  count,
  reviewOnly,
  scope,
}: {
  pool: SavedWord[];
  notebook?: SavedWord[];
  mode?: string;
  count: number;
  reviewOnly: boolean;
  /** Kept when starting a new round, so the learner stays in the same topic. */
  scope?: { topicId?: string; systemTopicId?: string };
}) {
  const { user } = useSession();
  const cache = useQueryClient();
  const kind = (mode || "typing") as StudyMode;
  // The deck is fixed for the whole run.
  const [deck] = useState(() => prepareModeDeck(pool, kind, count, reviewOnly));
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [hints, setHints] = useState(0);
  const [picked, setPicked] = useState<LetterTile[]>([]);
  const [results, setResults] = useState<
    { word: SavedWord; correct: boolean }[]
  >([]);
  const word = deck[index];
  const makeRound = (w: SavedWord): Round =>
    kind === "meaning"
      ? { options: meaningChoices(w, pool) }
      : buildRound(kind, w, pool);
  const [round, setRound] = useState<Round>(() =>
    word ? makeRound(word) : {},
  );
  const [accent, setAccent] = useAccent();
  const listening = kind === "listening";
  const choice = CHOICE_MODES.has(kind);
  const speak = (target?: SavedWord) => {
    if (target)
      playPronunciation(target, accent, () =>
        Alert.alert(SPEECH_ERROR.title, SPEECH_ERROR.message),
      );
  };
  // Listen-and-write plays each new word once; the learner can replay it.
  const spoken = useRef<string | null>(null);
  useEffect(() => {
    if (!listening || !word || answer !== null) return;
    const key = `${index}-${word.id}`;
    if (spoken.current === key) return;
    spoken.current = key;
    speak(word);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listening, index, word, answer]);
  useEffect(() => () => stopPronunciation(), []);
  const typed = normalizeAnswer(input) === normalizeAnswer(word?.word ?? "");
  const check = () => {
    if (kind === "meaning") setAnswer(input === word.meaningVi.trim());
    else if (kind === "recall" || kind === "cloze")
      setAnswer(input === word.word.trim());
    else if (kind === "scramble")
      setAnswer(isScrambleSolved(picked, word.word));
    else if (kind === "guess") setAnswer(guessCountsAsRemembered(typed, hints));
    else setAnswer(typed);
  };
  const next = async () => {
    if (busy || answer === null) return;
    setBusy(true);
    try {
      const saved = await markWord(word, answer, notebook);
      setResults((prev) => [...prev, { word, correct: answer }]);
      setIndex((i) => i + 1);
      setAnswer(null);
      setInput("");
      setHints(0);
      setPicked([]);
      if (deck[index + 1]) setRound(makeRound(deck[index + 1]));
      updateNotebookCache(cache, user?.id, saved);
    } catch (e) {
      Alert.alert("Chưa lưu được lượt ôn", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (!word)
    return (
      <>
        <Title small>
          {deck.length ? "Hoàn thành lượt luyện" : "Chưa có từ để luyện"}
        </Title>
        {!!deck.length && (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <StatTile
              label="Đúng"
              value={String(results.filter((r) => r.correct).length)}
            />
            <StatTile
              label="Cần ôn lại"
              value={String(results.filter((r) => !r.correct).length)}
            />
          </View>
        )}
        {results
          .filter((r) => !r.correct)
          .map((r) => (
            <PickRow
              key={r.word.id}
              title={r.word.word}
              note={r.word.meaningVi}
            />
          ))}
        <Copy muted>
          Kết quả ghi nhớ được lưu vào Sổ tay; lượt luyện này không cộng XP.
        </Copy>
        <PrimaryButton
          title="Chọn lượt luyện mới"
          onPress={() =>
            router.replace({
              pathname: "/vocabulary-study",
              params: {
                ...(scope?.topicId ? { topicId: scope.topicId } : {}),
                ...(scope?.systemTopicId
                  ? { systemTopicId: scope.systemTopicId }
                  : {}),
              },
            })
          }
        />
      </>
    );
  const locked = answer !== null;
  const heading = HEADINGS[kind] || "GÕ TỪ TIẾNG ANH";
  const free = (round.tiles ?? []).filter(
    (t) => !picked.some((p) => p.id === t.id),
  );
  const totalHints = maxHints(word.word);
  const guessedWithHint = kind === "guess" && answer === false && typed;
  const canCheck =
    kind === "scramble"
      ? picked.length === lettersOf(word.word).length
      : !!input.trim();
  return (
    <>
      <Copy muted>
        Câu {index + 1} / {deck.length}
      </Copy>
      <Card style={{ gap: 16, minHeight: 160, justifyContent: "center" }}>
        <Copy small muted>
          {heading}
        </Copy>
        {listening ? (
          <>
            <Segmented
              options={[
                { key: "US", label: "Giọng Mỹ" },
                { key: "UK", label: "Giọng Anh" },
              ]}
              value={accent}
              onChange={setAccent}
            />
            <PrimaryButton title="Nghe lại" onPress={() => speak(word)} />
          </>
        ) : kind === "cloze" ? (
          <>
            <Title small>{round.sentence}</Title>
            {!!word.exampleVi && <Copy muted>{word.exampleVi}</Copy>}
          </>
        ) : (
          <Title>{kind === "meaning" ? word.word : word.meaningVi}</Title>
        )}
        {kind === "meaning" && !!word.phonetic && (
          <Copy muted>{word.phonetic}</Copy>
        )}
        {kind === "fill" && <Text style={pattern}>{round.pattern}</Text>}
        {kind === "guess" && (
          <>
            <Text style={pattern}>{guessMask(word.word, hints)}</Text>
            {!locked && (
              <Copy small muted>
                Đã dùng {hints} gợi ý. Dùng gợi ý thì lượt này không tính là đã
                nhớ.
              </Copy>
            )}
          </>
        )}
      </Card>
      {choice &&
        (round.options ?? []).map((option) => (
          <PickRow
            key={option}
            title={option}
            selected={input === option}
            onPress={!locked ? () => setInput(option) : undefined}
          />
        ))}
      {kind === "scramble" && (
        <>
          <View style={tileRow} accessibilityLabel="Từ đang ghép">
            {picked.map((tile) => (
              <LetterButton
                key={tile.id}
                char={tile.char}
                filled
                disabled={locked}
                onPress={() =>
                  setPicked((prev) => prev.filter((p) => p.id !== tile.id))
                }
              />
            ))}
            {!picked.length && <Copy muted>Chạm vào các chữ cái bên dưới</Copy>}
          </View>
          <View style={tileRow}>
            {free.map((tile) => (
              <LetterButton
                key={tile.id}
                char={tile.char}
                disabled={locked}
                onPress={() => setPicked((prev) => [...prev, tile])}
              />
            ))}
          </View>
          {!locked && !!picked.length && (
            <TextButton title="Xóa hết" onPress={() => setPicked([])} />
          )}
        </>
      )}
      {!choice && kind !== "scramble" && (
        <Field
          label="Câu trả lời của bạn"
          value={input}
          onChangeText={setInput}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!locked}
          onSubmitEditing={() => {
            if (input.trim() && !locked) check();
          }}
        />
      )}
      {locked ? (
        <>
          <Title small>
            {answer
              ? "Chính xác!"
              : guessedWithHint
                ? "Đúng rồi, nhưng bạn đã dùng gợi ý"
                : "Cùng ghi nhớ lại nhé"}
          </Title>
          <Copy>
            {word.word} · {word.meaningVi}
          </Copy>
          {!!word.exampleEn && <Copy muted>{word.exampleEn}</Copy>}
          <TextButton title="Nghe phát âm" onPress={() => speak(word)} />
          <PrimaryButton
            title={index === deck.length - 1 ? "Xem kết quả" : "Câu tiếp theo"}
            loading={busy}
            onPress={() => void next()}
          />
        </>
      ) : (
        <>
          {kind === "guess" && (
            <TextButton
              title="Thêm 1 chữ cái"
              disabled={hints >= totalHints}
              onPress={() => setHints((h) => Math.min(totalHints, h + 1))}
            />
          )}
          <PrimaryButton
            title="Kiểm tra"
            disabled={!canCheck}
            onPress={check}
          />
          {kind === "guess" && (
            <TextButton
              title="Mình chưa nhớ"
              onPress={() => {
                setInput("");
                setAnswer(false);
              }}
            />
          )}
        </>
      )}
    </>
  );
}

const pattern = {
  fontFamily: fonts.bold,
  fontSize: 26,
  letterSpacing: 2,
  color: colors.navy,
} as const;
const tileRow = {
  flexDirection: "row",
  flexWrap: "wrap",
  gap: 8,
  minHeight: 52,
  alignItems: "center",
} as const;

function LetterButton({
  char,
  filled,
  disabled,
  onPress,
}: {
  char: string;
  filled?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Chữ ${char}`}
      disabled={disabled}
      onPress={onPress}
      style={{
        minWidth: 48,
        minHeight: 48,
        paddingHorizontal: 8,
        borderRadius: radius.md,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: filled ? colors.softYellow : colors.canvas,
        borderWidth: 1,
        borderColor: filled ? colors.yellow : colors.border,
      }}
    >
      <Text
        style={{ fontFamily: fonts.bold, fontSize: 20, color: colors.navy }}
      >
        {char.toLocaleUpperCase("en")}
      </Text>
    </PressableScale>
  );
}
