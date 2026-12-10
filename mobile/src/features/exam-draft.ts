import AsyncStorage from "@react-native-async-storage/async-storage";

/** Server answer of `POST /tests/{id}/submit` (fields used by the app). */
export type ExamSubmitResult = {
  attempt_id: string;
  test_name?: string | null;
  test_year?: number | null;
  listening_correct: number;
  reading_correct: number;
  total_correct: number;
  listening_score: number;
  reading_score: number;
  total_score: number;
  results?: {
    question_id: string;
    part: number;
    user_answer?: string | null;
    correct_answer: string;
    is_correct: boolean;
  }[];
};
/**
 * An exam in progress, kept on this device per account, test and Part scope
 * so a closed app can continue. Once the server has graded the exam the
 * graded result and its attempt id are kept too: a retry only re-saves the
 * same attempt and never grades it twice.
 */
export type ExamDraft = {
  answers: Record<string, string>;
  startedAt: number;
  flagged?: string[];
  attemptId?: string;
  result?: ExamSubmitResult;
  timeSpentSeconds?: number;
  completedAt?: string;
};
export const examDraftKey = (userId: string, testId: string, scope: string) =>
  `toeic_mobile_exam_draft:v1:${userId}:${testId}:${scope}`;

const isDraft = (value: unknown): value is ExamDraft => {
  if (!value || typeof value !== "object") return false;
  const d = value as ExamDraft;
  return (
    typeof d.startedAt === "number" &&
    Number.isFinite(d.startedAt) &&
    !!d.answers &&
    typeof d.answers === "object" &&
    !Array.isArray(d.answers)
  );
};
/** Reads a draft; unreadable or foreign data counts as "no draft". */
export async function loadExamDraft(key: string): Promise<ExamDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
export async function saveExamDraft(key: string, draft: ExamDraft) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or unavailable: the exam keeps running in memory.
  }
}
export async function clearExamDraft(key: string) {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Nothing else to do; a stale draft is ignored once its result is saved.
  }
}
