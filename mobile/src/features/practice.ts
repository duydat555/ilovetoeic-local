import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../core/api";
import type { RawQuestion } from "../services/learning";
import type { StudyAttempt } from "../../../packages/shared/src/types";
export async function testQuestions(testId: string): Promise<RawQuestion[]> {
  const result = await api<{
    standalone_questions: RawQuestion[];
    passages: (RawQuestion & { questions: RawQuestion[] })[];
  }>(`/tests/${encodeURIComponent(testId)}/full`);
  return [
    ...result.standalone_questions,
    ...result.passages.flatMap((p) =>
      p.questions.map((q) => ({
        ...q,
        passage_text: p.passage_text,
        passage_text_2: p.passage_text_2,
        passage_text_3: p.passage_text_3,
        audio_url: q.audio_url || p.audio_url,
        image_url: q.image_url || p.image_url,
      })),
    ),
  ].sort((a, b) => a.question_number - b.question_number);
}
/** Parts 1–2 read the options aloud: their text is the transcript and must
 *  stay hidden until the answer is checked (web `hiddenListeningText`). */
export function hidesChoiceText(part: number | undefined) {
  return part === 1 || part === 2;
}
/** Answer choices with the same rule as the web (`client/src/services/api.ts`
 *  and the server review): Part 2 always offers A–C, every other part A–D,
 *  even when an option has no stored text, so a listening item is always
 *  answerable. Missing text becomes "(A)". */
export function choices(question: RawQuestion) {
  const ids =
    question.part === 2
      ? (["A", "B", "C"] as const)
      : (["A", "B", "C", "D"] as const);
  const texts = [
    question.option_a,
    question.option_b,
    question.option_c,
    question.option_d,
  ];
  return ids.map((id, i) => {
    const text = String(texts[i] ?? "").trim();
    return { id, text: text || `(${id})` };
  });
}
/** Label shown for a choice; Parts 1–2 hide the transcript before checking. */
export function choiceLabel(
  question: RawQuestion,
  choice: { id: string; text: string },
  revealed: boolean,
) {
  return hidesChoiceText(question.part) && !revealed
    ? `Đáp án ${choice.id}`
    : choice.text;
}
/** Part 2 reads the question aloud: its text stays hidden until checked
 *  (web `getPracticeQuestionTitle`). */
export function questionPrompt(question: RawQuestion, revealed: boolean) {
  const text = question.question_text?.trim();
  if (question.part === 2 && !revealed)
    return "Nghe và chọn phương án phù hợp nhất.";
  if (text) return text;
  if (question.part === 2)
    return "Câu hỏi này chưa có lời thoại trong dữ liệu.";
  return question.part <= 2
    ? "Nghe và chọn phương án phù hợp nhất."
    : "Chọn đáp án đúng.";
}
export type WrongSource = "level" | "test";
/** Metadata the server uses to tell a real Level attempt from a retry
 *  (`_is_official_level_pass`); mirrors the web runner. */
export function practiceMetadata(options: {
  wrongSource: WrongSource | null;
  testId?: string;
  part?: number;
  level?: number;
  parts: number[];
}) {
  const levelPractice = !options.testId && !!options.level && !!options.part;
  return {
    source: options.wrongSource
      ? "wrong_practice"
      : levelPractice
        ? "level_practice"
        : "test_practice",
    is_wrong_retry: !!options.wrongSource,
    ...(options.wrongSource ? { wrong_source: options.wrongSource } : {}),
    selected_parts: options.parts,
    ...(levelPractice
      ? { selected_part: options.part, selected_level: options.level }
      : {}),
  };
}
/** A complete Level attempt (not a retry) and whether it reached 70%, same
 *  rule as the web Level page and the server. Never used for XP or scores. */
export function levelAttempt(attempt: StudyAttempt) {
  const meta = (attempt.metadata || {}) as Record<string, unknown>;
  const retry = !!(
    meta.is_wrong_retry ||
    meta.wrong_source ||
    meta.review_attempt_id ||
    meta.source === "wrong_practice"
  );
  if (meta.source !== "level_practice" || retry) return null;
  const part = Number(attempt.part ?? meta.selected_part);
  const level = Number(attempt.level ?? meta.selected_level);
  if (!Number.isInteger(part) || part < 1 || part > 7) return null;
  if (!Number.isInteger(level) || level < 1 || level > 5) return null;
  const total = Number(attempt.totalQuestions || 0);
  const answered = Number(attempt.answeredQuestions || 0);
  const correct = Number(attempt.correctAnswers || 0);
  const passed =
    total > 0 &&
    answered === total &&
    correct >= 0 &&
    correct <= total &&
    correct * 100 >= total * 70;
  return { part, level, passed };
}
export async function completePractice(attempt: StudyAttempt) {
  if (!attempt.userId) {
    const key = "toeic_mobile_guest_attempts:v1";
    const raw = await AsyncStorage.getItem(key);
    const old = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(old))
      throw new Error("Chưa đọc được lịch sử cũ. Bản cũ vẫn được giữ.");
    await AsyncStorage.setItem(
      key,
      JSON.stringify(
        [...old.filter((a) => a.id !== attempt.id), attempt].slice(-50),
      ),
    );
    return;
  }
  const entries = Object.entries(attempt.answers);
  for (let offset = 0; offset < entries.length; offset += 50)
    await api("/user-question-activity/batch", {
      method: "POST",
      body: JSON.stringify({
        attemptId: attempt.id,
        sourceType: attempt.testId ? "test" : "level",
        ...(attempt.testId
          ? { testId: attempt.testId }
          : { level: attempt.level }),
        answeredAt: attempt.completedAt,
        answers: entries
          .slice(offset, offset + 50)
          .map(([questionId, selectedAnswer]) => ({
            questionId,
            selectedAnswer,
          })),
      }),
    });
  await api(`/study-attempts/${encodeURIComponent(attempt.id)}`, {
    method: "PUT",
    body: JSON.stringify(attempt),
  });
}
export async function cacheSavedQuestion(
  userId: string,
  question: RawQuestion,
) {
  const key = `toeic_mobile_saved_content:v1:${userId}`;
  const raw = await AsyncStorage.getItem(key);
  const old = raw ? JSON.parse(raw) : {};
  if (!old || typeof old !== "object" || Array.isArray(old))
    throw new Error("Chưa đọc được câu đã lưu. Bản cũ vẫn được giữ.");
  await AsyncStorage.setItem(
    key,
    JSON.stringify({ ...old, [question.id]: question }),
  );
}
