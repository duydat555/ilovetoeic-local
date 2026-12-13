import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import {
  Stack,
  router,
  useLocalSearchParams,
  usePreventRemove,
} from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useKeepAwake } from "expo-keep-awake";
import { Flag, ListChecks } from "lucide-react-native";
import { Detail, LoadState, json } from "../components/detail";
import { Card, Copy, Title, Button } from "../components/ui";
import { guardedBackOptions } from "../components/guarded-back";
import { PressableScale as Pressable } from "../components/motion";
import { HtmlContent } from "../components/html-content";
import { QuestionAudio, QuestionImage } from "../components/question-media";
import {
  testQuestions,
  choices,
  choiceLabel,
  completePractice,
} from "../features/practice";
import {
  LISTENING_SECONDS,
  breakdownFromResults,
  buildExamGroups,
  examMinutes,
  formatDuration,
  isFullExam,
  parseParts,
  remainingSeconds,
  scopeLabel,
  serializeParts,
} from "../features/test-scope";
import {
  clearExamDraft,
  examDraftKey,
  loadExamDraft,
  saveExamDraft,
  type ExamDraft,
  type ExamSubmitResult,
} from "../features/exam-draft";
import { api, mediaUrl, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { useFeatureFlags } from "../core/features";
import { colors, fonts } from "../core/theme";
import type { RawQuestion } from "../services/learning";
import type { StudyAttempt } from "../../../packages/shared/src/types";

/** Keeps the screen on while it is mounted (only during a running exam). */
function ExamKeepAwake() {
  useKeepAwake("toeic-exam");
  return null;
}
const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
};
const plain = (html: string) => html.replace(/<[^>]*>/g, " ").trim();
const REFRESH_AFTER_SAVE = [
  "attempts",
  "attempt-review",
  "prediction",
  "level",
  "weekly",
  "summary",
  "wrong",
  "study-activity",
  "xp-history",
  "ranking",
  "radar",
  "notifications",
];

export default function Exam() {
  const {
    testId = "",
    title,
    parts: rawParts,
  } = useLocalSearchParams<{
    testId: string;
    title?: string;
    parts?: string;
  }>();
  const parts = useMemo(() => parseParts(rawParts), [rawParts]);
  const scope = serializeParts(parts);
  const durationSeconds = examMinutes(parts) * 60;
  const fullScope = parts.length === 7;
  const { user } = useSession();
  const flags = useFeatureFlags();
  const cache = useQueryClient();
  const userId = user?.id || "";
  const draftKey = userId && testId ? examDraftKey(userId, testId, scope) : "";
  const q = useQuery({
    queryKey: ["test-source", testId],
    queryFn: () => testQuestions(testId),
    enabled: !!testId && !!user,
  });
  const items = useMemo(
    () => (q.data || []).filter((item) => parts.includes(item.part)),
    [q.data, parts],
  );
  const groups = useMemo(() => buildExamGroups(items), [items]);
  const ordered = useMemo(() => groups.flatMap((g) => g.questions), [groups]);
  const full = isFullExam(parts, items.length);

  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [pending, setPending] = useState<ExamDraft | null>(null);
  const [started, setStarted] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  const [rawIndex, setGroupIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [showPalette, setShowPalette] = useState(false);
  const [result, setResult] = useState<ExamSubmitResult | null>(null);
  const [spent, setSpent] = useState(0);
  const [completedAt, setCompletedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const owner = useRef("");
  const submitting = useRef(false);
  const autoSubmitted = useRef(false);
  const list = useRef<React.ElementRef<typeof ScrollView>>(null);
  const topInset = useRef(0);

  // Restore an unfinished exam (or a graded one whose save failed).
  useEffect(() => {
    let live = true;
    if (!draftKey) return;
    void loadExamDraft(draftKey).then((draft) => {
      if (!live) return;
      if (draft?.result) {
        owner.current = userId;
        setAnswers(draft.answers);
        setFlagged(draft.flagged || []);
        setStarted(draft.startedAt);
        setResult(draft.result);
        setSpent(draft.timeSpentSeconds || 0);
        setCompletedAt(draft.completedAt || new Date().toISOString());
      } else if (draft) setPending(draft);
      setLoadedKey(draftKey);
    });
    return () => {
      live = false;
    };
  }, [draftKey, userId]);

  const left = started
    ? remainingSeconds(started, now, durationSeconds)
    : durationSeconds;
  const elapsed = durationSeconds - left;
  const draftReady = !draftKey || loadedKey === draftKey;
  const running = !!started && !result;
  // Full test: once 45 minutes have passed the Listening section is closed
  // and the exam continues at the first Reading group.
  const firstReading = groups.findIndex((g) => g.part >= 5);
  const clamped = Math.min(rawIndex, Math.max(0, groups.length - 1));
  const groupIndex =
    fullScope &&
    elapsed >= LISTENING_SECONDS &&
    firstReading >= 0 &&
    (groups[clamped]?.part ?? 5) <= 4
      ? firstReading
      : clamped;
  const group = groups[groupIndex];
  const listeningOpen =
    fullScope && !!group && group.part <= 4 && elapsed < LISTENING_SECONDS;
  const answeredCount = ordered.filter((item) => answers[item.id]).length;

  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [running]);

  // Keep progress on the device while answering.
  useEffect(() => {
    if (!draftKey || !started || result) return;
    void saveExamDraft(draftKey, { answers, flagged, startedAt: started });
  }, [answers, draftKey, flagged, result, started]);

  useEffect(() => {
    list.current?.scrollTo({ y: -topInset.current, animated: false });
  }, [groupIndex]);

  usePreventRemove(running || busy, ({ repeat }) =>
    busy
      ? Alert.alert("Đang lưu kết quả", "Chờ một chút để kết quả được lưu.")
      : Alert.alert(
          "Rời bài thi?",
          "Bài làm được giữ trên máy này. Đồng hồ vẫn tiếp tục chạy khi bạn rời đi.",
          [
            { text: "Thi tiếp", style: "cancel" },
            { text: "Rời bài", style: "destructive", onPress: repeat },
          ],
        ),
  );

  const buildAttempt = (
    graded: ExamSubmitResult,
    kept: Record<string, string>,
    seconds: number,
    doneAt: string,
  ): StudyAttempt => {
    const breakdown = breakdownFromResults(graded.results || []);
    return {
      id: graded.attempt_id,
      userId: owner.current,
      testId,
      testName: graded.test_name || title || "Đề thi TOEIC",
      testYear: graded.test_year ?? undefined,
      mode: "exam",
      part: parts.length === 1 ? parts[0] : undefined,
      totalQuestions: ordered.length,
      answeredQuestions: Object.keys(kept).length,
      correctAnswers: graded.total_correct,
      accuracyRate: ordered.length
        ? Math.round((graded.total_correct / ordered.length) * 100)
        : 0,
      timeSpentSeconds: seconds,
      answers: kept,
      questionIds: ordered.map((item) => item.id),
      listeningCorrect: graded.listening_correct,
      readingCorrect: graded.reading_correct,
      listeningScore: graded.listening_score,
      readingScore: graded.reading_score,
      totalScore: full ? graded.total_score : undefined,
      metadata: {
        test_name: graded.test_name || title,
        selected_parts: parts,
        scope_label: scopeLabel(parts),
        source: full ? "full_test" : "partial_test",
        is_partial: !full,
        part_breakdown: breakdown.map((b) => ({
          part: `Part ${b.part}`,
          correct: b.correct,
          total: b.total,
        })),
        partStats: breakdown,
      },
      completedAt: doneAt,
    };
  };

  const submit = async () => {
    if (submitting.current || !user || !started) return;
    if (owner.current && owner.current !== user.id) {
      setError("Tài khoản đã thay đổi. Hãy mở bài bằng đúng tài khoản.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    const ids = new Set(ordered.map((item) => item.id));
    const kept = Object.fromEntries(
      Object.entries(answers).filter(([id, value]) => ids.has(id) && value),
    );
    try {
      let graded = result;
      let seconds = spent;
      let doneAt = completedAt;
      if (!graded) {
        seconds = Math.min(durationSeconds, Math.max(0, elapsed));
        doneAt = new Date().toISOString();
        graded = await api<ExamSubmitResult>(
          `/tests/${encodeURIComponent(testId)}/submit`,
          json("POST", {
            user_id: user.id,
            mode: "exam",
            time_spent_seconds: seconds,
            question_ids: ordered.map((item) => item.id),
            selected_parts: parts,
            answers: Object.entries(kept).map(
              ([question_id, selected_option]) => ({
                question_id,
                selected_option,
              }),
            ),
          }),
        );
        setResult(graded);
        setSpent(seconds);
        setCompletedAt(doneAt);
        if (draftKey)
          await saveExamDraft(draftKey, {
            answers: kept,
            flagged,
            startedAt: started,
            attemptId: graded.attempt_id,
            result: graded,
            timeSpentSeconds: seconds,
            completedAt: doneAt,
          });
      }
      await completePractice(buildAttempt(graded, kept, seconds, doneAt));
      setSaved(true);
      if (draftKey) await clearExamDraft(draftKey);
      for (const key of REFRESH_AFTER_SAVE)
        void cache.invalidateQueries({ queryKey: [key] });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  // Time is up: submit exactly once.
  useEffect(() => {
    if (!running || left > 0 || !ordered.length || autoSubmitted.current)
      return;
    autoSubmitted.current = true;
    void submit();
  });

  const begin = (draft?: ExamDraft | null) => {
    owner.current = userId;
    autoSubmitted.current = false;
    const ids = new Set(items.map((item) => item.id));
    setAnswers(
      draft
        ? Object.fromEntries(
            Object.entries(draft.answers).filter(([id]) => ids.has(id)),
          )
        : {},
    );
    setFlagged(draft?.flagged?.filter((id) => ids.has(id)) || []);
    const timestamp = Date.now();
    setNow(timestamp);
    setStarted(draft?.startedAt ?? timestamp);
    setGroupIndex(0);
    setPending(null);
  };

  const canVisit = (index: number) => {
    if (index === groupIndex) return true;
    if (!fullScope || !groups[index]) return !!groups[index];
    if (listeningOpen) return index === groupIndex + 1;
    return groups[index].part >= 5 || !groups.some((g) => g.part >= 5);
  };
  const goTo = (index: number) => {
    if (canVisit(index)) setGroupIndex(index);
  };
  const advanceFrom = (id: string) =>
    setGroupIndex((i) =>
      groups[i]?.id === id ? Math.min(i + 1, groups.length - 1) : i,
    );
  const confirmSubmit = () => {
    const missing = ordered.length - answeredCount;
    Alert.alert(
      "Nộp bài thi?",
      `Bạn đã trả lời ${answeredCount}/${ordered.length} câu.${missing ? ` Còn ${missing} câu chưa làm.` : ""}${flagged.length ? ` ${flagged.length} câu đang đánh dấu.` : ""}`,
      [
        { text: "Thi tiếp", style: "cancel" },
        { text: "Nộp bài", onPress: () => void submit() },
      ],
    );
  };
  const examTitle = title || "Thi thử TOEIC";
  const gated = !!user && !flags.loading && flags.allowed("mock_test");

  if (running && gated && group) {
    const expired = left === 0;
    const sectionLeft = listeningOpen
      ? Math.max(0, LISTENING_SECONDS - elapsed)
      : left;
    const isLast = groupIndex >= groups.length - 1;
    const numbers = group.questions.map((item) => item.question_number);
    return (
      <>
        <Stack.Screen
          options={{ title: examTitle, ...guardedBackOptions(running || busy) }}
        />
        <ExamKeepAwake />
        <ScrollView
          ref={list}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          onScroll={(event) => {
            topInset.current = event.nativeEvent.contentInset.top;
          }}
          scrollEventThrottle={16}
          contentContainerStyle={{
            padding: 20,
            paddingBottom: 64,
            alignItems: "center",
          }}
        >
          <View style={{ width: "100%", maxWidth: 800, gap: 18 }}>
            <Card color={colors.blue} style={{ gap: 8 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    accessibilityLabel={`Thời gian còn lại ${clock(sectionLeft)}`}
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 26,
                      color: sectionLeft <= 300 ? colors.red : colors.navy,
                    }}
                  >
                    {clock(sectionLeft)}
                  </Text>
                  <Copy small muted>
                    {listeningOpen
                      ? "Phần Listening"
                      : fullScope
                        ? "Phần Reading"
                        : scopeLabel(parts)}
                  </Copy>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPalette ? "Ẩn danh sách câu" : "Danh sách câu"
                  }
                  accessibilityState={{ expanded: showPalette }}
                  onPress={() => setShowPalette((v) => !v)}
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    paddingHorizontal: 12,
                    borderRadius: 14,
                    backgroundColor: "white",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <ListChecks color={colors.navy} size={20} />
                  <Copy>
                    {answeredCount}/{ordered.length}
                  </Copy>
                </Pressable>
              </View>
            </Card>
            {showPalette && (
              <Card style={{ gap: 12 }}>
                <Copy small muted>
                  Xanh đậm: đã trả lời · Viền vàng: đang đánh dấu
                  {fullScope ? " · Không quay lại phần Listening" : ""}
                </Copy>
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  {groups.map((g, index) =>
                    g.questions.map((item) => {
                      const answered = !!answers[item.id];
                      const marked = flagged.includes(item.id);
                      const current = index === groupIndex;
                      const allowed = canVisit(index);
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Câu ${item.question_number}${answered ? ", đã trả lời" : ", chưa trả lời"}${marked ? ", đang đánh dấu" : ""}`}
                          accessibilityState={{
                            disabled: !allowed,
                            selected: current,
                          }}
                          disabled={!allowed}
                          onPress={() => {
                            goTo(index);
                            setShowPalette(false);
                          }}
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: answered
                              ? colors.navy
                              : colors.canvas,
                            borderWidth: marked || current ? 2 : 1,
                            borderColor: marked
                              ? colors.yellow
                              : current
                                ? colors.navy
                                : colors.line,
                            opacity: allowed ? 1 : 0.4,
                          }}
                        >
                          <Text
                            style={{
                              fontFamily: fonts.medium,
                              fontSize: 14,
                              color: answered ? "white" : colors.navy,
                            }}
                          >
                            {item.question_number}
                          </Text>
                        </Pressable>
                      );
                    }),
                  )}
                </View>
              </Card>
            )}
            <Title small>
              Part {group.part} · Câu {numbers[0]}
              {numbers.length > 1 ? `–${numbers[numbers.length - 1]}` : ""}
            </Title>
            {expired ? (
              <Card>
                <Copy>
                  {busy
                    ? "Đã hết thời gian. Bài đang được nộp…"
                    : "Đã hết thời gian. Hãy nộp bài để xem kết quả."}
                </Copy>
              </Card>
            ) : (
              <ExamGroupView
                key={group.id}
                group={group}
                locked={fullScope && group.part <= 4}
                answers={answers}
                flagged={flagged}
                onAnswer={(id, choice) =>
                  setAnswers((old) => ({ ...old, [id]: choice }))
                }
                onFlag={(id) =>
                  setFlagged((old) =>
                    old.includes(id)
                      ? old.filter((x) => x !== id)
                      : [...old, id],
                  )
                }
                onAudioEnded={() => advanceFrom(group.id)}
              />
            )}
            {error ? <Copy>{error}</Copy> : null}
            {!expired && (
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Câu trước"
                    secondary
                    disabled={groupIndex === 0 || !canVisit(groupIndex - 1)}
                    onPress={() => goTo(groupIndex - 1)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Câu tiếp"
                    disabled={isLast}
                    onPress={() => goTo(groupIndex + 1)}
                  />
                </View>
              </View>
            )}
            <Button
              title={busy ? "Đang nộp…" : "Nộp bài thi"}
              yellow
              disabled={busy}
              onPress={() => (expired ? void submit() : confirmSubmit())}
            />
          </View>
        </ScrollView>
      </>
    );
  }

  const correct = result?.total_correct ?? 0;
  const answered = Object.values(answers).filter(Boolean).length;
  const wrong = Math.max(0, answered - correct);
  const skipped = Math.max(0, ordered.length - answered);
  const breakdown = breakdownFromResults(result?.results || []);
  const hasListening = parts.some((p) => p <= 4);
  const hasReading = parts.some((p) => p >= 5);
  return (
    <Detail title={examTitle} auth>
      <LoadState
        query={{
          ...q,
          isPending: q.isPending || !draftReady,
        }}
        empty={!items.length}
        emptyText="Đề này chưa có câu hỏi cho phạm vi đã chọn."
      >
        {result ? (
          <>
            <Card color={colors.blue} style={{ gap: 10 }}>
              {full ? (
                <>
                  <Copy muted>Điểm TOEIC dự đoán</Copy>
                  <Title>{result.total_score}/990</Title>
                  <Copy>
                    Listening {result.listening_score} · Reading{" "}
                    {result.reading_score}
                  </Copy>
                </>
              ) : (
                <>
                  <Title small>Kết quả luyện thi một phần</Title>
                  <Copy muted>
                    Bài một phần không quy đổi thành điểm TOEIC toàn đề.
                  </Copy>
                </>
              )}
              {hasListening && (
                <Copy>Listening: {result.listening_correct} câu đúng</Copy>
              )}
              {hasReading && (
                <Copy>Reading: {result.reading_correct} câu đúng</Copy>
              )}
            </Card>
            <Card style={{ gap: 8 }}>
              <Copy>
                Đúng {correct} · Sai {wrong} · Bỏ qua {skipped} (trên{" "}
                {ordered.length} câu)
              </Copy>
              <Copy muted>Thời gian làm bài: {formatDuration(spent)}</Copy>
              {breakdown.map((row) => (
                <Copy key={row.part}>
                  Part {row.part}: {row.correct}/{row.total} câu đúng
                </Copy>
              ))}
            </Card>
            <Copy muted>
              {saved
                ? "Đã lưu kết quả."
                : busy
                  ? "Đang lưu kết quả…"
                  : "Kết quả chưa được lưu."}
            </Copy>
            {error ? <Copy>{error}</Copy> : null}
            {!saved && (
              <Button
                title={busy ? "Đang lưu…" : "Thử lưu kết quả lại"}
                disabled={busy}
                onPress={() => void submit()}
              />
            )}
            <Button
              title="Xem lại chi tiết"
              disabled={!saved}
              onPress={() =>
                router.replace({
                  pathname: "/attempt-review",
                  params: { id: result.attempt_id },
                })
              }
            />
            <Button
              title="Về thư viện đề"
              secondary
              disabled={busy}
              onPress={() => router.back()}
            />
          </>
        ) : pending ? (
          <Card style={{ gap: 16 }}>
            <Title small>Bạn có bài thi đang làm dở</Title>
            <Copy>
              Đã trả lời{" "}
              {items.filter((item) => pending.answers[item.id]).length}/
              {items.length} câu ·{" "}
              {remainingSeconds(pending.startedAt, now, durationSeconds) > 0
                ? `còn ${clock(remainingSeconds(pending.startedAt, now, durationSeconds))}`
                : "đã hết giờ, bài sẽ được nộp ngay"}
            </Copy>
            <Button title="Làm tiếp" onPress={() => begin(pending)} />
            <Button
              title="Làm lại từ đầu"
              secondary
              onPress={() => {
                if (draftKey) void clearExamDraft(draftKey);
                begin(null);
              }}
            />
          </Card>
        ) : (
          <Card style={{ gap: 16 }}>
            <Title small>Sẵn sàng thử sức?</Title>
            <Copy>
              {scopeLabel(parts)} · {items.length} câu · {durationSeconds / 60}{" "}
              phút
            </Copy>
            <Copy muted>
              {full
                ? "Bài nghe tự phát một lần và chuyển câu khi kết thúc; phần Listening đóng sau 45 phút. "
                : "Bài một phần chỉ hiển thị số câu đúng, không quy đổi điểm TOEIC toàn đề. "}
              Hết giờ bài sẽ tự nộp. Đáp án và giải thích xuất hiện sau khi nộp.
            </Copy>
            <Button title="Bắt đầu thi" onPress={() => begin(null)} />
          </Card>
        )}
      </LoadState>
    </Detail>
  );
}

function ExamGroupView({
  group,
  locked,
  answers,
  flagged,
  onAnswer,
  onFlag,
  onAudioEnded,
}: {
  group: ReturnType<typeof buildExamGroups>[number];
  locked: boolean;
  answers: Record<string, string>;
  flagged: string[];
  onAnswer: (id: string, choice: string) => void;
  onFlag: (id: string) => void;
  onAudioEnded: () => void;
}) {
  const audio = mediaUrl(group.audioUrl);
  const image = mediaUrl(group.imageUrl, "image");
  return (
    <>
      {audio && (
        <QuestionAudio
          uri={audio}
          autoPlay={locked}
          locked={locked}
          onEnded={locked ? onAudioEnded : undefined}
        />
      )}
      {image && <QuestionImage uri={image} />}
      {group.passages.map((html, i) => (
        <HtmlContent key={i} html={html} />
      ))}
      {group.questions.map((item) => (
        <ExamQuestion
          key={item.id}
          question={item}
          selected={answers[item.id]}
          flagged={flagged.includes(item.id)}
          onAnswer={(choice) => onAnswer(item.id, choice)}
          onFlag={() => onFlag(item.id)}
        />
      ))}
    </>
  );
}

function ExamQuestion({
  question,
  selected,
  flagged,
  onAnswer,
  onFlag,
}: {
  question: RawQuestion;
  selected?: string;
  flagged: boolean;
  onAnswer: (choice: string) => void;
  onFlag: () => void;
}) {
  return (
    <Card style={{ gap: 12 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Title small>Câu {question.question_number}</Title>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            flagged
              ? `Bỏ đánh dấu câu ${question.question_number}`
              : `Đánh dấu câu ${question.question_number}`
          }
          accessibilityState={{ selected: flagged }}
          onPress={onFlag}
          style={{
            minWidth: 44,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Flag
            color={flagged ? colors.navy : colors.muted}
            fill={flagged ? colors.yellow : "transparent"}
            size={22}
          />
        </Pressable>
      </View>
      {question.part === 1 ? (
        <Copy muted>Chọn câu mô tả đúng nhất bức ảnh.</Copy>
      ) : question.part === 2 ? (
        <Copy muted>Chọn câu đáp lại phù hợp nhất.</Copy>
      ) : (
        <HtmlContent html={question.question_text} />
      )}
      {choices(question).map((c) => {
        const active = selected === c.id;
        return (
          <Pressable
            key={c.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={`${c.id}. ${plain(choiceLabel(question, c, false))}`}
            onPress={() => onAnswer(c.id)}
            style={{
              minHeight: 48,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 12,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: active ? colors.navy : colors.line,
              backgroundColor: active ? colors.blue : "white",
            }}
          >
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: active ? colors.navy : colors.canvas,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.medium,
                  fontSize: 15,
                  color: active ? "white" : colors.navy,
                }}
              >
                {c.id}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Copy>{plain(choiceLabel(question, c, false))}</Copy>
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}
