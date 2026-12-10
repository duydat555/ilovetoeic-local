import { api } from "../core/api";
export interface RawQuestion {
  id: string;
  part: number;
  question_number: number;
  question_text: string | null;
  option_a: string | null;
  option_b: string | null;
  option_c: string | null;
  option_d: string | null;
  correct_answer: string;
  explanation_vi: string | null;
  tu_vung?: string | null;
  audio_url?: string;
  image_url?: string;
  passage_text?: string;
  passage_text_2?: string;
  passage_text_3?: string;
  transcript?: string;
  test_id?: string;
  difficulty_level?: number;
  passage_id?: string | null;
  group_id?: string | null;
  audio_group_id?: string | null;
  /** Vietnamese translation: of the passage for passage questions,
   *  of the question otherwise (web `formatQuestionObject`). */
  dich_nghia?: string | null;
  dich_nghia_dap_an?: string | null;
  explanation_en?: string | null;
  format_status?: string | null;
  passage_text_vi_html?: string | null;
  passage_text_2_vi_html?: string | null;
  passage_text_3_vi_html?: string | null;
}
export interface TestItem {
  source?: string;
  id: string;
  name: string;
  year: number;
  total_questions?: number;
  duration_minutes?: number;
}
export interface LevelSummary {
  part: number;
  level: number;
  question_count: number;
}
type PassageFields = Partial<
  Pick<
    RawQuestion,
    | "passage_text"
    | "passage_text_2"
    | "passage_text_3"
    | "transcript"
    | "format_status"
    | "passage_text_vi_html"
    | "passage_text_2_vi_html"
    | "passage_text_3_vi_html"
  >
>;
/** `response_format=v2` sends each passage once in `passages`; merge it back
 *  into its questions exactly like the web (`client/src/services/api.ts`). */
export function mergeLevelPassages(result: {
  questions?: RawQuestion[];
  passages?: Record<string, PassageFields> | null;
}): RawQuestion[] {
  const passages =
    result.passages && typeof result.passages === "object"
      ? result.passages
      : {};
  return (Array.isArray(result.questions) ? result.questions : []).map((q) => {
    const passage = q.passage_id ? passages[q.passage_id] : undefined;
    if (!passage) return q;
    const merged = { ...q };
    for (const [key, value] of Object.entries(passage))
      if (value !== null && value !== undefined)
        (merged as Record<string, unknown>)[key] = value;
    return merged;
  });
}
export const learningApi = {
  tests: () => api<{ data: TestItem[] }>("/tests").then((r) => r.data),
  summary: () =>
    api<{ data: LevelSummary[] }>("/practice-by-level/summary").then(
      (r) => r.data,
    ),
  questions: (part: number, level: number) =>
    api<{
      questions?: RawQuestion[];
      passages?: Record<string, PassageFields>;
    }>(
      `/practice-by-level/questions?part=${part}&level=${level}&response_format=v2`,
    ).then(mergeLevelPassages),
  studySummary: () =>
    api<{
      totalQuestions: number;
      correctQuestions: number;
      accuracyRate: number;
    }>("/study-summary"),
};
