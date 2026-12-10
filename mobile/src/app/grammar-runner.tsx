import React, { useMemo, useState } from "react";
import { Alert, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { uuid } from "expo";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Detail, LoadState } from "../components/detail";
import { PressableScale as Pressable } from "../components/motion";
import { Button, Card, Copy, Title } from "../components/ui";
import { HtmlContent } from "../components/html-content";
import {
  grammarService,
  parseAnswerTranslations,
  parseGrammarVocabulary,
  saveGrammarAnswer,
  type GrammarQuestion,
  type GrammarQuestionFilters,
  type GrammarVocabularyEntry,
  type GrammarSourceCategory,
} from "../services/grammar";
import { GrammarNavigator } from "../components/grammar-navigator";
import { colors, fonts } from "../core/theme";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import {
  PROGRESS_WARNING,
  questionStatus,
  recordAnswer,
  updateProgress,
  useGrammarProgress,
  wrongQuestionsFor,
} from "../features/grammar-progress";
import {
  findExisting,
  fromTranslation,
  getWords,
  lookupError,
  saveWord,
  translateWord,
  unsavableReason,
  type SavedWord,
} from "../services/vocabulary";

const LETTERS = ["a", "b", "c", "d"] as const;
const PAGE = 20;
const plain = (html?: string) =>
  (html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function filtersFromParams(
  p: Record<string, string | undefined>,
  offset: number,
): GrammarQuestionFilters {
  const mode = (
    ["topic", "bank", "difficulty"].includes(p.mode || "") ? p.mode : "topic"
  ) as GrammarQuestionFilters["mode"];
  const category = ["book", "supplementary", "all"].includes(
    p.sourceCategory || "",
  )
    ? (p.sourceCategory as GrammarSourceCategory)
    : undefined;
  return {
    mode,
    topicId: p.topicId || undefined,
    subtopicId: p.subtopicId || undefined,
    bankSetId: p.bankSetId || undefined,
    testId: p.testId || undefined,
    difficultyLevel: p.difficultyLevel ? +p.difficultyLevel : undefined,
    sourceCategory: category,
    offset,
    limit: PAGE,
  };
}

function Choice({
  letter,
  text,
  state,
  onPress,
}: {
  letter: string;
  text: string;
  state: "idle" | "right" | "wrong" | "dim";
  onPress: () => void;
}) {
  const bg =
    state === "right"
      ? colors.softGreen
      : state === "wrong"
        ? colors.softRed
        : colors.canvas;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${letter}. ${text}`}
      accessibilityState={{
        disabled: state !== "idle",
        selected: state === "wrong" || state === "right",
      }}
      disabled={state !== "idle"}
      onPress={onPress}
      style={{
        minHeight: 52,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor:
          state === "right"
            ? colors.green
            : state === "wrong"
              ? colors.red
              : colors.line,
        backgroundColor: bg,
        padding: 14,
        flexDirection: "row",
        gap: 10,
        opacity: state === "dim" ? 0.6 : 1,
      }}
    >
      <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>
        {letter}.
      </Text>
      <Text
        style={{
          flex: 1,
          fontFamily: fonts.regular,
          fontSize: 15,
          lineHeight: 22,
          color: colors.navy,
        }}
      >
        {text}
      </Text>
    </Pressable>
  );
}

function VocabularyRow({
  entry,
  context,
  notebook,
  signedIn,
}: {
  entry: GrammarVocabularyEntry;
  context: string;
  notebook: SavedWord[] | undefined;
  signedIn: boolean;
}) {
  const { user } = useSession();
  const cache = useQueryClient();
  const [message, setMessage] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () => {
      const translation = await translateWord(entry.word, context);
      const reason = unsavableReason(translation);
      if (reason) throw new Error(reason);
      // Read the current notebook first so an existing word keeps its progress.
      const current = await cache.fetchQuery({
        queryKey: ["vocabulary", user?.id],
        queryFn: getWords,
        staleTime: 15_000,
      });
      return saveWord(fromTranslation(translation, uuid.v4()), current);
    },
    onMutate: () => setMessage(""),
    onSuccess: () => {
      setJustSaved(true);
      void cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
    },
    onError: (e) => setMessage(lookupError(e, errorMessage)),
  });
  const saved = justSaved || !!findExisting(notebook, entry.word);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Copy>
            {entry.word}
            {entry.partOfSpeech ? ` (${entry.partOfSpeech})` : ""}
            {entry.meaning ? `: ${entry.meaning}` : ""}
          </Copy>
        </View>
        {signedIn && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              saved ? `Đã lưu từ ${entry.word}` : `Lưu từ ${entry.word}`
            }
            accessibilityState={{ disabled: saved || save.isPending }}
            disabled={saved || save.isPending}
            onPress={() => save.mutate()}
            style={{
              minWidth: 64,
              minHeight: 44,
              paddingHorizontal: 12,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: saved ? colors.softGreen : colors.yellow,
              opacity: save.isPending ? 0.6 : 1,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 13,
                color: colors.navy,
              }}
            >
              {saved ? "Đã lưu" : save.isPending ? "Đang lưu…" : "Lưu"}
            </Text>
          </Pressable>
        )}
      </View>
      {!!message && <Copy small>{message}</Copy>}
    </View>
  );
}

function Explanation({
  q,
  notebook,
  signedIn,
}: {
  q: GrammarQuestion;
  notebook: SavedWord[] | undefined;
  signedIn: boolean;
}) {
  const translations = parseAnswerTranslations(q.answer_translation_vi);
  const vocab = parseGrammarVocabulary(q.vocabulary);
  const explanation = q.explanation_vi || q.explanation_en;
  const context = plain(q.question_text).slice(0, 200);
  return (
    <>
      {!!explanation && (
        <Card style={{ gap: 8 }}>
          <Title small>Giải thích</Title>
          <HtmlContent html={explanation} />
        </Card>
      )}
      {!!q.translation_vi && (
        <Card style={{ gap: 8 }}>
          <Title small>Dịch câu</Title>
          <HtmlContent html={q.translation_vi} />
        </Card>
      )}
      {translations.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Title small>Nghĩa các đáp án</Title>
          {translations.map((t, i) => (
            <Copy key={`${t.letter}-${i}`}>
              {t.letter ? `(${t.letter}) ` : ""}
              {t.word ? `${t.word}` : ""}
              {t.partOfSpeech ? ` (${t.partOfSpeech})` : ""}
              {t.word ? ": " : ""}
              {t.meaning}
            </Copy>
          ))}
        </Card>
      )}
      {vocab.length > 0 && (
        <Card style={{ gap: 10 }}>
          <Title small>Từ vựng</Title>
          {vocab.map((v, i) => (
            <VocabularyRow
              key={`${v.word}-${i}`}
              entry={v}
              context={context}
              notebook={notebook}
              signedIn={signedIn}
            />
          ))}
        </Card>
      )}
    </>
  );
}

export default function GrammarRunner() {
  const p = useLocalSearchParams<Record<string, string>>();
  const { user } = useSession();
  const reviewKey = p.review || "";
  const progress = useGrammarProgress(user?.id);
  const [reviewList, setReviewList] = useState<GrammarQuestion[] | null>(null);
  const [localAnswers, setAnswers] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState("");
  const [storeWarning, setStoreWarning] = useState("");
  const [attemptId] = useState(
    () =>
      `gr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  );
  // A wrong-question run keeps a fixed list (answering right would otherwise shrink it under the learner).
  if (reviewKey && reviewList === null && !progress.loading)
    setReviewList(wrongQuestionsFor(progress.progress, reviewKey));
  const seeded = !progress.loading;
  // Stored answers are restored for normal practice; a wrong-question run starts clean.
  const answers = useMemo(
    () => ({
      ...(reviewKey ? {} : progress.progress.answers),
      ...localAnswers,
    }),
    [reviewKey, progress.progress.answers, localAnswers],
  );
  const baseFilters = filtersFromParams(p, 0);
  const q = useInfiniteQuery({
    queryKey: ["grammar-questions", baseFilters],
    enabled: !reviewKey,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      grammarService.getQuestions({ ...baseFilters, offset: pageParam }),
    getNextPageParam: (last, all) =>
      last.pagination.has_more && last.data.length
        ? all.reduce((n, page) => n + page.data.length, 0)
        : undefined,
  });
  const notebook = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user,
  });
  const questions = useMemo(() => {
    if (reviewKey) return reviewList ?? [];
    const seen = new Set<string>();
    const out: GrammarQuestion[] = [];
    for (const page of q.data?.pages ?? [])
      for (const item of page.data)
        if (!seen.has(item.membership_id)) {
          seen.add(item.membership_id);
          out.push(item);
        }
    return out;
  }, [reviewKey, reviewList, q.data]);
  const total = reviewKey
    ? questions.length
    : (q.data?.pages[0]?.pagination.total ?? questions.length);
  const hasMore = !reviewKey && !!q.hasNextPage;
  const current = questions[index];
  const sync = useMutation({
    mutationFn: (v: { question: GrammarQuestion; answer: string }) =>
      saveGrammarAnswer(attemptId, v.question, v.answer),
  });
  const answer = current ? answers[current.membership_id] || "" : "";
  const checked = !!answer;
  const correct = current?.correct_answer?.trim().toUpperCase();
  const score = useMemo(() => {
    let right = 0;
    let done = 0;
    for (const item of questions) {
      const status = questionStatus(item, answers);
      if (status !== "unanswered") done += 1;
      if (status === "correct") right += 1;
    }
    return { right, done };
  }, [questions, answers]);
  const choose = (key: string) => {
    if (!current || checked) return;
    setAnswers((a) => ({ ...a, [current.membership_id]: key }));
    if (user) {
      sync.mutate({ question: current, answer: key });
      void updateProgress(user.id, (prev) =>
        recordAnswer(prev, current, key),
      ).then((r) => setStoreWarning(r.ok ? "" : PROGRESS_WARNING));
    }
  };
  const finish = () =>
    Alert.alert(
      "Đã luyện hết nội dung",
      `Bạn trả lời đúng ${score.right}/${score.done} câu.`,
    );
  const next = async () => {
    if (index + 1 < questions.length) {
      sync.reset();
      setIndex(index + 1);
      return;
    }
    if (hasMore) {
      setLoadMoreError("");
      const before = questions.length;
      const result = await q.fetchNextPage();
      if (result.isError) {
        setLoadMoreError("Chưa tải được thêm câu hỏi. Hãy thử lại.");
        return;
      }
      const loaded = result.data?.pages.reduce(
        (n, pg) => n + pg.data.length,
        0,
      );
      if ((loaded ?? 0) > before) {
        sync.reset();
        setIndex(index + 1);
        return;
      }
    }
    finish();
  };
  const jump = (i: number) => {
    sync.reset();
    setIndex(i);
    setNavOpen(false);
  };
  const gate = {
    isPending: (!reviewKey && q.isPending) || !seeded,
    error: reviewKey ? null : q.error,
    refetch: () => q.refetch(),
  };
  const warning = progress.warning || storeWarning;
  return (
    <Detail title={reviewKey ? "Ôn câu sai" : "Luyện ngữ pháp"}>
      <LoadState
        query={gate}
        empty={!current}
        emptyText={
          reviewKey
            ? "Phần này chưa còn câu sai nào cần ôn."
            : "Chưa có nội dung."
        }
      >
        {current && (
          <>
            {!!warning && (
              <Card color={colors.softYellow}>
                <Copy>{warning}</Copy>
              </Card>
            )}
            <Copy muted>
              Câu {index + 1}/{total}
              {score.done ? ` · Đúng ${score.right}/${score.done}` : ""}
            </Copy>
            <Button
              title="Danh sách câu hỏi"
              secondary
              disabled={sync.isPending || !!sync.error}
              onPress={() => setNavOpen(true)}
            />
            <HtmlContent html={current.question_text} />
            <View style={{ gap: 10 }}>
              {LETTERS.map((letter) => {
                const text = current[`option_${letter}`];
                const key = letter.toUpperCase();
                if (!text) return null;
                const state = !checked
                  ? "idle"
                  : key === correct
                    ? "right"
                    : key === answer
                      ? "wrong"
                      : "dim";
                return (
                  <Choice
                    key={key}
                    letter={key}
                    text={plain(text)}
                    state={state}
                    onPress={() => choose(key)}
                  />
                );
              })}
            </View>
            {checked && (
              <>
                <Card
                  color={answer === correct ? colors.softGreen : colors.softRed}
                  style={{ gap: 6 }}
                >
                  <Title small>
                    {answer === correct ? "Chính xác!" : "Chưa đúng"}
                  </Title>
                  <Copy>Đáp án đúng là {correct}</Copy>
                </Card>
                <Explanation
                  q={current}
                  notebook={notebook.data}
                  signedIn={!!user}
                />
                {sync.error && (
                  <Card color={colors.softYellow} style={{ gap: 10 }}>
                    <Copy>
                      Chưa lưu được kết quả: {errorMessage(sync.error)}
                    </Copy>
                    <Button
                      title="Thử lưu kết quả lại"
                      disabled={sync.isPending}
                      onPress={() =>
                        sync.variables && sync.mutate(sync.variables)
                      }
                    />
                  </Card>
                )}
                {!!loadMoreError && (
                  <Card color={colors.softYellow}>
                    <Copy>{loadMoreError}</Copy>
                  </Card>
                )}
                <Button
                  title={
                    q.isFetchingNextPage
                      ? "Đang tải câu tiếp theo…"
                      : "Câu tiếp theo"
                  }
                  disabled={
                    sync.isPending || !!sync.error || q.isFetchingNextPage
                  }
                  onPress={() => void next()}
                />
              </>
            )}
            <GrammarNavigator
              visible={navOpen}
              questions={questions}
              total={total}
              currentIndex={index}
              answers={answers}
              hasMore={hasMore}
              loadingMore={q.isFetchingNextPage}
              onSelect={jump}
              onLoadMore={() => void q.fetchNextPage()}
              onClose={() => setNavOpen(false)}
            />
          </>
        )}
      </LoadState>
    </Detail>
  );
}
