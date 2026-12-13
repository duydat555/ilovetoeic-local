import { parseParts } from "../features/test-scope";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  AppState,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import {
  Stack,
  router,
  useLocalSearchParams,
  usePreventRemove,
} from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  CheckCircle,
  Check,
  EyeOff,
  FileText,
  Languages,
  RotateCcw,
} from "lucide-react-native";
import { ActionButton, ActionRow } from "../components/actions";
import { guardedBackOptions } from "../components/guarded-back";
import RenderHTML, { defaultSystemFonts } from "react-native-render-html";
import {
  Card,
  Title,
  Copy,
  Button,
  BoneyardSkeleton,
  ErrorState,
  ui,
} from "../components/ui";
import { QuestionAudio, QuestionImage } from "../components/question-media";
import { HtmlContent } from "../components/html-content";
import { EvidencePanel, KeyVocabulary } from "../components/evidence-panel";
import { AiExplain } from "../components/ai-explain";
import { parseQuestionEvidence } from "../features/question-extras";
import { colors, fonts } from "../core/theme";
import { learningApi, type RawQuestion } from "../services/learning";
import { useFeatureFlags } from "../core/features";
import { useSession } from "../core/session";
import { useBookmarks } from "../core/bookmarks";
import {
  cacheSavedQuestion,
  choiceLabel,
  choices,
  completePractice,
  practiceMetadata,
  questionPrompt,
  testQuestions,
  type WrongSource,
} from "../features/practice";
import { buildPracticeGroups } from "../features/practice-groups";
import {
  createActivityQueue,
  levelSessionKey,
  practiceSessions,
  type PracticeSession,
} from "../services/practice-session";
import {
  invalidatePracticeProgress,
  practiceProgress,
} from "../services/practice-progress";
import { errorMessage, mediaUrl } from "../core/api";
import { answerFeedback } from "../../modules/toeic-native";
import type { StudyAttempt } from "../../../packages/shared/src/types";
const htmlStyle = {
  color: colors.navy,
  fontFamily: fonts.regular,
  fontSize: 17,
  lineHeight: 28,
};
const htmlSmall = { ...htmlStyle, fontSize: 15 };
const systemFonts = [...defaultSystemFonts, ...Object.values(fonts)];
/** Evidence quotes parsed from the explanation, when it has "Dẫn chứng". */
function QuestionEvidence({
  explanation,
  number,
}: {
  explanation?: string | null;
  number: number;
}) {
  const evidence = useMemo(
    () => parseQuestionEvidence(explanation),
    [explanation],
  );
  if (!evidence) return null;
  return (
    <EvidencePanel evidence={evidence} title={`Giải thích câu ${number}`} />
  );
}
const IDLE_FLUSH_MS = 12_000;
const newAttemptId = () =>
  `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
type Sync = "idle" | "saving" | "saved" | "error";
export default function PracticeRunner() {
  const flags = useFeatureFlags();
  const params = useLocalSearchParams<{
    part: string;
    level: string;
    testId: string;
    title: string;
    questionId: string;
    source: string;
    parts: string;
    wrongSource: string;
  }>();
  const part = Math.max(1, Math.min(7, Number(params.part) || 5));
  const level = Math.max(1, Math.min(5, Number(params.level) || 1));
  const testId = params.testId || undefined;
  const wrongSource: WrongSource | null =
    params.wrongSource === "level" || params.wrongSource === "test"
      ? params.wrongSource
      : params.source === "wrong_retry"
        ? testId
          ? "test"
          : "level"
        : null;
  const levelPractice = !testId;
  const { user } = useSession();
  const userId = user?.id || "";
  // Resume only a full Level set: retries reopen from the latest wrong list.
  const sessionKey =
    levelPractice && !wrongSource && !params.questionId && userId
      ? levelSessionKey(part, level)
      : null;
  const query = useQuery({
    enabled: flags.allowed("mock_test"),
    queryKey: [
      "practice-run",
      userId,
      testId || "",
      part,
      level,
      params.questionId || "",
      params.parts || "all",
      wrongSource || "",
    ],
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      let questions: RawQuestion[] = testId
        ? (await testQuestions(testId)).filter((q) =>
            parseParts(params.parts).includes(q.part),
          )
        : await learningApi.questions(part, level);
      if (params.questionId)
        questions = questions.filter((q) => q.id === params.questionId);
      else if (wrongSource) {
        if (!userId) throw new Error("Đăng nhập để luyện lại câu sai.");
        const wrong = await practiceProgress.wrongList(
          wrongSource,
          wrongSource === "test" ? { testId } : { part, level },
        );
        const ids = new Set(wrong.map((w) => w.questionId));
        questions = questions.filter((q) => ids.has(q.id));
        if (!questions.length)
          throw new Error(
            "Bạn không còn câu sai nào trong mục này để luyện lại.",
          );
      }
      let session: PracticeSession | null = null;
      if (sessionKey)
        // A missing draft never blocks practice.
        session = await practiceSessions.get(sessionKey).catch(() => null);
      return { questions, session };
    },
  });
  const [run, setRun] = useState(0);
  if (!flags.allowed("mock_test"))
    return (
      <Card>
        <Copy muted>
          Tính năng này đang tạm nghỉ. Hãy quay lại và chọn nội dung học khác.
        </Copy>
      </Card>
    );
  if (query.isPending)
    return (
      <View style={{ padding: 24 }}>
        <BoneyardSkeleton />
      </View>
    );
  if (query.isError)
    return (
      <View style={{ padding: 24, gap: 16 }}>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
        <Button title="Quay lại" secondary onPress={() => router.back()} />
      </View>
    );
  if (!query.data.questions.length)
    return (
      <View style={{ padding: 24 }}>
        <Copy>Chưa có câu hỏi phù hợp.</Copy>
      </View>
    );
  return (
    <RunnerBody
      // A new load or "Làm lại từ đầu" starts a fresh run.
      key={`${query.dataUpdatedAt}:${run}`}
      items={query.data.questions}
      session={run ? null : query.data.session}
      sessionKey={sessionKey}
      userId={userId}
      part={part}
      level={level}
      testId={testId}
      title={params.title}
      wrongSource={wrongSource}
      onRestart={() => {
        if (sessionKey)
          void practiceSessions.remove(sessionKey).catch(() => undefined);
        setRun((n) => n + 1);
      }}
    />
  );
}
function RunnerBody({
  items,
  session,
  sessionKey,
  userId,
  part,
  level,
  testId,
  title,
  wrongSource,
  onRestart,
}: {
  items: RawQuestion[];
  session: PracticeSession | null;
  sessionKey: string | null;
  userId: string;
  part: number;
  level: number;
  testId?: string;
  title?: string;
  wrongSource: WrongSource | null;
  onRestart: () => void;
}) {
  const levelPractice = !testId;
  const { user } = useSession();
  const [owner] = useState(userId);
  const bookmarks = useBookmarks();
  const cache = useQueryClient();
  const width = useWindowDimensions().width;
  const groups = useMemo(
    () => buildPracticeGroups(items, { level: levelPractice }),
    [items, levelPractice],
  );
  // A saved draft (same key as the web) restores answers, checked groups,
  // position, time and the attempt id.
  const [restored] = useState(() => {
    const valid = new Set(items.map((q) => q.id));
    const ids = new Set(groups.map((g) => g.id));
    if (!session?.attemptId) return null;
    return {
      attemptId: session.attemptId,
      answers: Object.fromEntries(
        Object.entries(session.answers || {}).filter(([id]) => valid.has(id)),
      ),
      checked: (session.checkedGroupIds || []).filter((id) => ids.has(id)),
      groupIndex: Math.min(
        Math.max(0, session.currentGroupIndex || 0),
        groups.length - 1,
      ),
      seconds: Math.max(0, session.secondsSpent || 0),
    };
  });
  const [groupIndex, setGroupIndex] = useState(restored?.groupIndex ?? 0);
  const [answers, setAnswers] = useState<Record<string, string>>(
    restored?.answers ?? {},
  );
  const [checked, setChecked] = useState<string[]>(restored?.checked ?? []);
  const [finished, setFinished] = useState(false);
  const resumed = !!restored && Object.keys(restored.answers).length > 0;
  const [showTranscript, setShowTranscript] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const [sync, setSync] = useState<Sync>("idle");
  const [syncError, setSyncError] = useState("");
  const [attemptId] = useState(() => restored?.attemptId ?? newAttemptId());
  const submitted = useRef<StudyAttempt | null>(null);
  // Time spent counts only while the app is in the foreground.
  const seconds = useRef<{ base: number; since: number | null }>({
    base: restored?.seconds ?? 0,
    since: null,
  });
  const elapsed = useCallback(
    () =>
      Math.round(
        seconds.current.base +
          (seconds.current.since
            ? (Date.now() - seconds.current.since) / 1000
            : 0),
      ),
    [],
  );
  useEffect(() => {
    seconds.current.since = Date.now();
  }, []);
  const firstNumber = useMemo(() => {
    const map: Record<string, number> = {};
    items.forEach((q, i) => (map[q.id] = i + 1));
    return map;
  }, [items]);
  const queue = useMemo(
    () =>
      createActivityQueue(() =>
        !userId
          ? null
          : levelPractice
            ? { attemptId, sourceType: "level", level }
            : { attemptId, sourceType: "test", testId },
      ),
    [attemptId, level, levelPractice, testId, userId],
  );
  const syncRef = useRef<Sync>("idle");
  const latest = useRef({ answers, checked, groupIndex, finished });
  useEffect(() => {
    latest.current = { answers, checked, groupIndex, finished };
  });
  const saveDraft = useCallback(() => {
    const draft = latest.current;
    if (!sessionKey || !Object.keys(draft.answers).length) return;
    if (syncRef.current === "saved" || syncRef.current === "saving") return;
    void practiceSessions
      .save({
        sessionKey,
        attemptId,
        sourceType: "level",
        level,
        partScope: String(part),
        currentGroupIndex: draft.groupIndex,
        secondsSpent: elapsed(),
        answers: draft.answers,
        checkedGroupIds: draft.checked,
      })
      .catch(() => undefined);
  }, [attemptId, elapsed, level, part, sessionKey]);
  // Keep the server draft in step with real progress (not every second).
  useEffect(() => {
    if (finished || !sessionKey || !Object.keys(answers).length) return;
    const timer = setTimeout(saveDraft, 400);
    return () => clearTimeout(timer);
  }, [answers, checked, groupIndex, finished, sessionKey, saveDraft]);
  // Background: stop the clock, send answers and the draft.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (!seconds.current.since) seconds.current.since = Date.now();
      } else if (state === "background") {
        seconds.current = { base: elapsed(), since: null };
        void queue.flush();
        if (!latest.current.finished) saveDraft();
      }
    });
    return () => sub.remove();
  }, [elapsed, queue, saveDraft]);
  // Leaving the screen: answers and the draft are kept for next time.
  useEffect(
    () => () => {
      void queue.flush();
      if (!latest.current.finished || syncRef.current === "error") saveDraft();
    },
    [queue, saveDraft],
  );
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (idle.current) clearTimeout(idle.current);
    },
    [],
  );
  const group = groups[Math.min(groupIndex, Math.max(groups.length - 1, 0))];
  const groupChecked = !!group && checked.includes(group.id);
  const allAnswered = !!group && group.questions.every((q) => answers[q.id]);
  const correct = items.filter(
    (q) => answers[q.id] === q.correct_answer,
  ).length;
  const checkedCount = groups
    .filter((g) => checked.includes(g.id))
    .reduce((n, g) => n + g.questions.length, 0);
  const save = async () => {
    if (syncRef.current === "saving" || syncRef.current === "saved") return;
    if (owner !== (user?.id || "")) {
      setSyncError(
        "Tài khoản đã thay đổi. Hãy mở lại bài bằng đúng tài khoản.",
      );
      setSync("error");
      return;
    }
    syncRef.current = "saving";
    setSync("saving");
    try {
      if (!submitted.current) {
        const parts = [...new Set(items.map((q) => q.part))].sort(
          (a, b) => a - b,
        );
        submitted.current = {
          id: attemptId,
          userId: owner,
          mode: "practice",
          ...(testId ? { testId, testName: title } : {}),
          ...(parts.length === 1 ? { part: parts[0] } : {}),
          ...(levelPractice ? { level } : {}),
          totalQuestions: items.length,
          answeredQuestions: items.filter((q) => answers[q.id]).length,
          correctAnswers: correct,
          accuracyRate: items.length
            ? Math.round((correct / items.length) * 100)
            : 0,
          timeSpentSeconds: elapsed(),
          listeningCorrect: items.filter(
            (q) => q.part <= 4 && answers[q.id] === q.correct_answer,
          ).length,
          readingCorrect: items.filter(
            (q) => q.part >= 5 && answers[q.id] === q.correct_answer,
          ).length,
          answers,
          questionIds: items.map((q) => q.id),
          metadata: practiceMetadata({
            wrongSource,
            testId,
            part: levelPractice ? part : undefined,
            level: levelPractice ? level : undefined,
            parts,
          }),
          completedAt: new Date().toISOString(),
        };
      }
      // completePractice sends every answer (same attempt id) before the
      // result, so the in-progress queue is no longer needed.
      queue.clear();
      await completePractice(submitted.current);
      syncRef.current = "saved";
      setSync("saved");
      if (sessionKey)
        void practiceSessions.remove(sessionKey).catch(() => undefined);
      void invalidatePracticeProgress(cache);
    } catch (e) {
      syncRef.current = "error";
      setSync("error");
      setSyncError(errorMessage(e));
    }
  };
  const restart = () => {
    // The old run is discarded: never write its draft back after the reset.
    syncRef.current = "saved";
    onRestart();
  };
  const leaveGuard =
    sync === "saving" ||
    (finished && sync === "error") ||
    (!finished && Object.keys(answers).length > 0);
  usePreventRemove(leaveGuard, ({ repeat }) => {
    if (sync === "saving") {
      Alert.alert(
        "Đang lưu kết quả",
        "Đợi một chút để kết quả được lưu xong nhé.",
      );
      return;
    }
    if (finished)
      return Alert.alert(
        "Kết quả chưa được lưu",
        "Nếu rời đi bây giờ, lượt luyện này chưa được ghi vào tiến độ.",
        [
          { text: "Thử lưu lại", onPress: () => void save() },
          { text: "Rời đi", style: "destructive", onPress: repeat },
        ],
      );
    Alert.alert(
      "Rời bài luyện?",
      sessionKey
        ? "Bài làm dở được giữ lại, lần sau bạn có thể học tiếp."
        : "Lượt này chưa xong nên chưa được tính kết quả. Các câu đã trả lời vẫn được ghi nhận.",
      [
        { text: "Học tiếp", style: "cancel" },
        { text: "Rời bài", style: "destructive", onPress: repeat },
      ],
    );
  });
  if (finished) {
    const rate = Math.round((correct / items.length) * 100);
    const wrongCount = items.length - correct;
    return (
      <ScrollView
        key="summary"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 24, gap: 22, alignItems: "center" }}
      >
        <Stack.Screen
          options={{
            title: "Kết quả luyện tập",
            ...guardedBackOptions(leaveGuard),
          }}
        />
        <CheckCircle color={colors.green} size={72} />
        <Title>Thêm một bước tiến!</Title>
        <Copy>
          Bạn trả lời đúng {correct}/{items.length} câu ({rate}%).
        </Copy>
        {levelPractice && (
          <Copy muted>
            {wrongSource
              ? "Lượt ôn câu sai giúp bạn nhớ lâu hơn và không tính vào Level."
              : `Cần đúng từ 70% cả bộ câu hỏi để được ghi nhận Level ${level}.`}
          </Copy>
        )}
        <Card style={{ width: "100%", gap: 14 }}>
          <Copy muted>
            {sync === "saved"
              ? user
                ? "Kết quả đã được lưu vào tài khoản của bạn."
                : "Kết quả đã được lưu trên thiết bị."
              : sync === "error"
                ? "Chưa lưu được kết quả. Hãy kiểm tra kết nối rồi thử lại."
                : "Đang lưu kết quả…"}
          </Copy>
          {sync === "error" && <Text style={ui.error}>{syncError}</Text>}
          {sync === "error" && (
            <Button title="Thử lưu lại" onPress={() => void save()} />
          )}
        </Card>
        {levelPractice && user && wrongCount > 0 && sync === "saved" && (
          <Button
            title={`Luyện lại ${wrongCount} câu sai`}
            yellow
            onPress={() =>
              router.replace({
                pathname: "/practice-runner",
                params: { part, level, wrongSource: "level" },
              })
            }
          />
        )}
        <Button
          title="Làm lại từ đầu"
          secondary
          disabled={sync === "saving"}
          onPress={restart}
        />
        <Button
          title="Về luyện tập"
          disabled={sync === "saving"}
          onPress={() => router.back()}
        />
      </ScrollView>
    );
  }
  const audio = mediaUrl(group.audioUrl, "audio");
  const image = mediaUrl(group.imageUrl, "image");
  const firstNo = firstNumber[group.questions[0].id];
  const lastNo = firstNumber[group.questions[group.questions.length - 1].id];
  const isLast = groupIndex >= groups.length - 1;
  const toggleBookmark = async (question: RawQuestion) => {
    try {
      if (!bookmarks.saved[question.id])
        await cacheSavedQuestion(userId || "guest", question);
      await bookmarks.toggle(question.id);
    } catch (e) {
      Alert.alert("Chưa lưu được câu hỏi", errorMessage(e));
    }
  };
  return (
    <ScrollView
      key={groupIndex}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 24, paddingBottom: 70, gap: 20 }}
    >
      <Stack.Screen
        options={{
          title: wrongSource
            ? "Luyện lại câu sai"
            : testId
              ? "Luyện đề thi"
              : `Part ${part} · Level ${level}`,
          ...guardedBackOptions(leaveGuard),
        }}
      />
      {resumed && (
        <Card color={colors.blue} style={{ gap: 10 }}>
          <Copy>Bạn đang học tiếp lượt làm dở lần trước.</Copy>
          <ActionRow>
            <ActionButton
              title="Làm lại từ đầu"
              icon={RotateCcw}
              onPress={restart}
            />
          </ActionRow>
        </Card>
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Copy>
          {firstNo === lastNo ? `Câu ${firstNo}` : `Câu ${firstNo}–${lastNo}`} /{" "}
          {items.length}
        </Copy>
        <Copy muted>Part {group.part}</Copy>
      </View>
      <View
        style={{ height: 5, borderRadius: 3, backgroundColor: colors.line }}
      >
        <View
          style={{
            width: `${(checkedCount / items.length) * 100}%`,
            height: 5,
            borderRadius: 3,
            backgroundColor: colors.navy,
          }}
        />
      </View>
      {!!bookmarks.error && <Text style={ui.error}>{bookmarks.error}</Text>}
      {audio && <QuestionAudio key={audio} uri={audio} />}
      {image && <QuestionImage key={image} uri={image} />}
      {group.passages.map((html, i) => (
        <Card key={i}>
          <HtmlContent html={html} />
        </Card>
      ))}
      {groupChecked && (group.transcript || group.translation) && (
        <View style={{ gap: 12 }}>
          <ActionRow>
            {!!group.transcript && (
              <ActionButton
                title={showTranscript ? "Ẩn lời thoại" : "Xem lời thoại"}
                icon={showTranscript ? EyeOff : FileText}
                onPress={() => setShowTranscript((v) => !v)}
              />
            )}
            {!!group.translation && (
              <ActionButton
                title={showTranslation ? "Ẩn bản dịch" : "Xem bản dịch"}
                icon={Languages}
                onPress={() => setShowTranslation((v) => !v)}
              />
            )}
          </ActionRow>
          {showTranscript && !!group.transcript && (
            <Card>
              <HtmlContent html={group.transcript} />
            </Card>
          )}
          {showTranslation && !!group.translation && (
            <Card>
              <RenderHTML
                contentWidth={Math.max(200, width - 88)}
                source={{ html: group.translation }}
                baseStyle={htmlSmall}
                systemFonts={systemFonts}
              />
            </Card>
          )}
        </View>
      )}
      {group.questions.map((question) => {
        const selected = answers[question.id];
        const saved = !!bookmarks.saved[question.id];
        return (
          <View key={question.id} style={{ gap: 14 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Title small>Câu {firstNumber[question.id]}</Title>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  saved
                    ? `Bỏ lưu câu ${firstNumber[question.id]}`
                    : `Lưu câu ${firstNumber[question.id]}`
                }
                onPress={() => void toggleBookmark(question)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Bookmark
                  color={colors.navy}
                  fill={saved ? colors.yellow : "transparent"}
                  size={24}
                />
              </Pressable>
            </View>
            <HtmlContent html={questionPrompt(question, groupChecked)} />
            {choices(question).map((choice) => {
              const label = choiceLabel(question, choice, groupChecked);
              return (
                <Card
                  key={choice.id}
                  color={
                    groupChecked && question.correct_answer === choice.id
                      ? colors.softGreen
                      : groupChecked && selected === choice.id
                        ? colors.softRed
                        : selected === choice.id
                          ? colors.blue
                          : colors.canvas
                  }
                  onPress={
                    groupChecked
                      ? undefined
                      : () =>
                          setAnswers((old) => ({
                            ...old,
                            [question.id]: choice.id,
                          }))
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                    minHeight: 56,
                  }}
                >
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor:
                        selected === choice.id ? colors.navy : "white",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: selected === choice.id ? "white" : colors.navy,
                        fontFamily: fonts.medium,
                      }}
                    >
                      {choice.id}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    {label === choice.text ? (
                      <HtmlContent html={label} lookup={false} />
                    ) : (
                      <Text style={htmlSmall}>{label}</Text>
                    )}
                  </View>
                  {groupChecked && choice.id === question.correct_answer && (
                    <Check color={colors.green} size={22} />
                  )}
                </Card>
              );
            })}
            {groupChecked && (
              <>
                <Card color={colors.blue} style={{ gap: 10 }}>
                  <Title small>
                    {selected === question.correct_answer
                      ? "Chính xác!"
                      : `Chưa đúng, đáp án là ${question.correct_answer}`}
                  </Title>
                  {!parseQuestionEvidence(question.explanation_vi) && (
                    <RenderHTML
                      contentWidth={Math.max(200, width - 88)}
                      source={{
                        html:
                          question.explanation_vi ||
                          `Đáp án đúng: ${question.correct_answer}`,
                      }}
                      baseStyle={htmlSmall}
                      systemFonts={systemFonts}
                    />
                  )}
                </Card>
                <AiExplain questionId={question.id} selected={selected} />
                <QuestionEvidence
                  explanation={question.explanation_vi}
                  number={firstNumber[question.id]}
                />
                <KeyVocabulary tuVung={question.tu_vung} />
              </>
            )}
          </View>
        );
      })}
      <Button
        title={
          groupChecked
            ? isLast
              ? "Xem kết quả"
              : "Câu tiếp theo"
            : "Kiểm tra đáp án"
        }
        disabled={!allAnswered}
        onPress={() => {
          if (!groupChecked) {
            setChecked((old) => [...old, group.id]);
            for (const q of group.questions) queue.add(q.id, answers[q.id]);
            if (idle.current) clearTimeout(idle.current);
            idle.current = setTimeout(() => void queue.flush(), IDLE_FLUSH_MS);
            answerFeedback(
              group.questions.every((q) => answers[q.id] === q.correct_answer),
            );
          } else if (isLast) {
            setFinished(true);
            // Saved as soon as the summary opens; the button is only a retry.
            void save();
          } else {
            setGroupIndex((i) => i + 1);
            setShowTranscript(false);
            setShowTranslation(false);
          }
        }}
      />
    </ScrollView>
  );
}
