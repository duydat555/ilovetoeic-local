import React, { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { Stack, router, useLocalSearchParams, usePathname } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Detail, LoadState, Chips } from "../components/detail";
import { Card, Copy, Title, Button } from "../components/ui";
import { HtmlContent } from "../components/html-content";
import { EvidencePanel } from "../components/evidence-panel";
import { AiExplain } from "../components/ai-explain";
import { parseQuestionEvidence } from "../features/question-extras";
import { QuestionAudio, QuestionImage } from "../components/question-media";
import { api, mediaUrl } from "../core/api";
import { useSession } from "../core/session";
import { featureForPath, useFeatureFlags } from "../core/features";
import { colors } from "../core/theme";
import {
  attemptBreakdown,
  attemptParts,
  formatDuration,
  isFullAttempt,
  serializeParts,
} from "../features/test-scope";
import type {
  StudyAttemptReviewQuestion,
  StudyAttempt,
} from "../../../packages/shared/src/types";

type Filter = "all" | "wrong" | "correct" | "skipped";
type ReviewGroup = {
  id: string;
  audioUrl?: string;
  imageUrl?: string;
  passageText: string;
  transcript: string;
  questions: StudyAttemptReviewQuestion[];
};
/** One audio / image / passage per group of consecutive questions. */
function reviewGroups(questions: readonly StudyAttemptReviewQuestion[]) {
  const groups: ReviewGroup[] = [];
  let lastKey = "";
  for (const item of questions) {
    const shared =
      item.part >= 3 && (item.passageText || item.audioUrl || item.transcript)
        ? `${item.part}|${item.audioUrl || ""}|${item.passageText || ""}|${item.transcript || ""}`
        : "";
    const previous = groups[groups.length - 1];
    if (previous && shared && shared === lastKey) {
      previous.questions.push(item);
      continue;
    }
    lastKey = shared;
    groups.push({
      id: item.id,
      audioUrl: item.audioUrl,
      imageUrl: item.imageUrl,
      passageText: item.passageText,
      transcript: item.transcript,
      questions: [item],
    });
  }
  return groups;
}
const plain = (html: string) => html.replace(/<[^>]*>/g, " ").trim();

export default function AttemptReview() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const { user, ready } = useSession();
  const flags = useFeatureFlags();
  const feature = featureForPath(usePathname());
  const allowed =
    ready &&
    !!user &&
    (!feature || (!flags.loading && !flags.error && flags.allowed(feature)));
  const [filter, setFilter] = useState<Filter>("all");
  const q = useQuery({
    queryKey: ["attempt-review", id],
    queryFn: () =>
      api<{ questions: StudyAttemptReviewQuestion[]; attempt: StudyAttempt }>(
        `/study-attempts/${encodeURIComponent(id)}`,
      ),
    enabled: !!id && !!user,
  });
  const questions = useMemo(() => q.data?.questions || [], [q.data]);
  const counts = useMemo(
    () => ({
      all: questions.length,
      wrong: questions.filter((x) => x.status === "wrong").length,
      correct: questions.filter((x) => x.status === "correct").length,
      skipped: questions.filter((x) => x.status === "skipped").length,
    }),
    [questions],
  );
  const groups = useMemo(
    () =>
      reviewGroups(
        filter === "all"
          ? questions
          : questions.filter((x) => x.status === filter),
      ),
    [filter, questions],
  );
  if (!allowed || !q.data)
    return (
      <Detail title="Xem lại bài" auth>
        <LoadState
          query={{ ...q, isPending: !!id && q.isPending }}
          empty={!id}
          emptyText="Không tìm thấy lượt làm bài này."
        >
          {null}
        </LoadState>
      </Detail>
    );
  const attempt = q.data.attempt;
  return (
    <>
      <Stack.Screen options={{ title: "Xem lại bài" }} />
      <FlatList
        data={groups}
        keyExtractor={(g) => g.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 20, paddingBottom: 64, gap: 16 }}
        initialNumToRender={6}
        windowSize={7}
        ListHeaderComponent={
          <AttemptSummary
            attempt={attempt}
            questions={questions}
            counts={counts}
            filter={filter}
            onFilter={setFilter}
          />
        }
        ListEmptyComponent={
          <Card>
            <Copy muted>
              {questions.length
                ? "Không có câu nào trong mục này."
                : "Không còn câu hỏi của lượt này để xem lại."}
            </Copy>
          </Card>
        }
        renderItem={({ item }) => <ReviewGroupCard group={item} />}
      />
    </>
  );
}

function AttemptSummary({
  attempt,
  questions,
  counts,
  filter,
  onFilter,
}: {
  attempt: StudyAttempt;
  questions: StudyAttemptReviewQuestion[];
  counts: Record<Filter, number>;
  filter: Filter;
  onFilter: (f: Filter) => void;
}) {
  const full = isFullAttempt(attempt);
  const parts = attemptParts(attempt);
  const saved = attemptBreakdown(attempt);
  const breakdown = saved.length
    ? saved
    : [...new Set(questions.map((x) => x.part))]
        .sort((a, b) => a - b)
        .map((part) => ({
          part,
          correct: questions.filter(
            (x) => x.part === part && x.status === "correct",
          ).length,
          total: questions.filter((x) => x.part === part).length,
        }));
  const total = attempt.totalQuestions || questions.length;
  const correct = attempt.correctAnswers;
  const wrong = Math.max(0, attempt.answeredQuestions - correct);
  const skipped = Math.max(0, total - attempt.answeredQuestions);
  const hasListening = parts.some((p) => p <= 4);
  const hasReading = parts.some((p) => p >= 5);
  return (
    <View style={{ gap: 16, marginBottom: 4 }}>
      <Card color={colors.blue} style={{ gap: 8 }}>
        <Title small>{attempt.testName || "Đề thi TOEIC"}</Title>
        <Copy muted>
          {attempt.mode === "exam" ? "Thi thử" : "Luyện tập"}
          {attempt.completedAt
            ? ` · ${new Date(attempt.completedAt).toLocaleDateString("vi-VN")}`
            : ""}
          {` · ${formatDuration(attempt.timeSpentSeconds)}`}
        </Copy>
        {full ? (
          <>
            <Title>{attempt.totalScore}/990</Title>
            <Copy>
              Listening {attempt.listeningScore} · Reading{" "}
              {attempt.readingScore}
            </Copy>
          </>
        ) : attempt.mode === "exam" ? (
          <Copy muted>
            Bài một phần không quy đổi thành điểm TOEIC toàn đề.
          </Copy>
        ) : null}
        {attempt.mode === "exam" && hasListening && (
          <Copy>Listening: {attempt.listeningCorrect ?? 0} câu đúng</Copy>
        )}
        {attempt.mode === "exam" && hasReading && (
          <Copy>Reading: {attempt.readingCorrect ?? 0} câu đúng</Copy>
        )}
        <Copy>
          Đúng {correct} · Sai {wrong} · Bỏ qua {skipped} ·{" "}
          {Math.round(attempt.accuracyRate)}%
        </Copy>
      </Card>
      {breakdown.length > 0 && (
        <Card style={{ gap: 6 }}>
          <Title small>Theo từng Part</Title>
          {breakdown.map((row) => (
            <Copy key={row.part}>
              Part {row.part}: {row.correct}/{row.total} câu đúng
              {row.total
                ? ` · ${Math.round((row.correct / row.total) * 100)}%`
                : ""}
            </Copy>
          ))}
        </Card>
      )}
      {(counts.wrong > 0 || attempt.testId) && (
        <View style={{ gap: 12 }}>
          {counts.wrong > 0 && (
            <Button
              title={`Luyện ${counts.wrong} câu sai`}
              yellow
              onPress={() =>
                router.push({
                  pathname: "/wrong-questions",
                  params: {
                    source: attempt.testId ? "test" : "level",
                    ...(attempt.testId ? { testId: attempt.testId } : {}),
                  },
                })
              }
            />
          )}
          {attempt.testId && attempt.mode === "exam" && (
            <Button
              title="Thi lại đề này"
              secondary
              onPress={() =>
                router.push({
                  pathname: "/test-setup",
                  params: {
                    testId: attempt.testId!,
                    title: attempt.testName || "Đề thi TOEIC",
                    mode: "exam",
                    parts: serializeParts(parts),
                  },
                })
              }
            />
          )}
        </View>
      )}
      <Chips<Filter>
        items={[
          { value: "all", label: `Tất cả (${counts.all})` },
          { value: "wrong", label: `Sai (${counts.wrong})` },
          { value: "correct", label: `Đúng (${counts.correct})` },
          { value: "skipped", label: `Bỏ qua (${counts.skipped})` },
        ]}
        value={filter}
        onChange={onFilter}
      />
    </View>
  );
}

function ReviewGroupCard({ group }: { group: ReviewGroup }) {
  const audio = mediaUrl(group.audioUrl);
  const image = mediaUrl(group.imageUrl, "image");
  return (
    <Card style={{ gap: 14 }}>
      {audio && <QuestionAudio uri={audio} />}
      {image && <QuestionImage uri={image} />}
      {!!group.passageText && <HtmlContent html={group.passageText} />}
      {group.questions.map((item) => (
        <ReviewQuestion key={item.id} item={item} />
      ))}
      {!!group.transcript && (
        <View style={{ gap: 6 }}>
          <Copy muted>Lời thoại</Copy>
          <HtmlContent html={group.transcript} />
        </View>
      )}
    </Card>
  );
}

function ReviewQuestion({ item }: { item: StudyAttemptReviewQuestion }) {
  const status =
    item.status === "correct"
      ? "Đúng"
      : item.status === "wrong"
        ? "Sai"
        : "Bỏ qua";
  const evidence = useMemo(
    () => parseQuestionEvidence(item.explanation),
    [item.explanation],
  );
  return (
    <View style={{ gap: 10 }}>
      <Title small>
        Câu {item.questionNumber || item.displayNumber} · Part {item.part} ·{" "}
        {status}
      </Title>
      <HtmlContent html={item.promptText} />
      {item.choices.map((c) => {
        const isCorrect = c.id === item.correctAnswer;
        const isPicked = c.id === item.selectedAnswer;
        return (
          <View
            key={c.id}
            style={{
              padding: 12,
              borderRadius: 14,
              backgroundColor: isCorrect
                ? colors.softGreen
                : isPicked
                  ? colors.softRed
                  : colors.canvas,
            }}
          >
            <Copy>
              {c.id}. {plain(c.text)}
              {isCorrect ? " · Đáp án đúng" : isPicked ? " · Bạn chọn" : ""}
            </Copy>
          </View>
        );
      })}
      <Copy>
        Đã chọn: {item.selectedAnswer || "Bỏ qua"} · Đáp án:{" "}
        {item.correctAnswer}
      </Copy>
      <AiExplain questionId={item.id} selected={item.selectedAnswer} />
      {evidence ? (
        <EvidencePanel
          evidence={evidence}
          title={`Giải thích câu ${item.questionNumber || item.displayNumber}`}
        />
      ) : (
        <HtmlContent html={item.explanation} />
      )}
      <HtmlContent html={item.translation} />
    </View>
  );
}
