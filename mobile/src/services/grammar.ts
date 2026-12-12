import { api, API_URL as API_BASE_URL } from "../core/api";

export type GrammarMode = "topic" | "bank" | "difficulty";
export type GrammarSourceCategory = "book" | "supplementary" | "all";

export interface GrammarSubtopic {
  id: string;
  topic_id: string;
  title_vi: string;
  description_vi?: string;
  level?: number;
  question_count: number;
  source_category?: "book" | "supplementary";
}

export interface GrammarTopic {
  id: string;
  title_vi: string;
  description_vi?: string;
  icon?: string;
  order_index?: number;
  question_count: number;
  book_question_count?: number;
  supplementary_question_count?: number;
  subtopics: GrammarSubtopic[];
}

export interface GrammarBankTest {
  test_id: string;
  test_name: string;
  question_count: number;
}

export interface GrammarBank {
  set_id: string;
  set_name: string;
  year?: number;
  question_count: number;
  test_count: number;
  tests: GrammarBankTest[];
}

export interface GrammarDifficulty {
  level: number;
  name_vi: string;
  question_count: number;
}

export interface GrammarCatalog {
  question_count: number;
  mode_counts: Record<GrammarMode, number>;
  topics: GrammarTopic[];
  banks: GrammarBank[];
  difficulties: GrammarDifficulty[];
}

export interface GrammarQuestion {
  membership_id: string;
  question_id: string;
  source_mode: GrammarMode;
  source_category?: "book" | "supplementary";
  topic_id?: string;
  subtopic_id?: string;
  bank_set_id?: string;
  test_id?: string;
  question_text: string;
  option_a?: string;
  option_b?: string;
  option_c?: string;
  option_d?: string;
  correct_answer: string;
  explanation_en?: string;
  explanation_vi?: string;
  translation_vi?: string;
  answer_translation_vi?: string;
  vocabulary?: string;
  difficulty_level?: number;
  difficulty_name_vi?: string;
  topic_name_vi?: string;
  subtopic_name_vi?: string;
  bank_set_name?: string;
  test_name?: string;
  question_number?: number;
}

export interface GrammarQuestionFilters {
  mode: GrammarMode;
  topicId?: string;
  subtopicId?: string;
  bankSetId?: string;
  testId?: string;
  difficultyLevel?: number;
  sourceCategory?: GrammarSourceCategory;
  offset?: number;
  limit?: number;
}

export interface GrammarQuestionPage {
  data: GrammarQuestion[];
  pagination: {
    offset: number;
    limit: number;
    total: number;
    has_more: boolean;
  };
}

const parseResponse = async <T>(response: Response): Promise<T> => {
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(body?.detail || "Không thể tải dữ liệu ngữ pháp.");
  return body as T;
};

let cachedCatalog: { data: GrammarCatalog; timestamp: number } | null = null;
const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export const grammarService = {
  async getCatalog(forceRefresh = false): Promise<GrammarCatalog> {
    const now = Date.now();
    if (
      !forceRefresh &&
      cachedCatalog &&
      now - cachedCatalog.timestamp < CATALOG_CACHE_TTL_MS
    ) {
      return cachedCatalog.data;
    }
    const response = await fetch(`${API_BASE_URL}/grammar/catalog`);
    const body = await parseResponse<GrammarCatalog & { success: boolean }>(
      response,
    );
    cachedCatalog = { data: body, timestamp: Date.now() };
    return body;
  },

  async getQuestions(
    filters: GrammarQuestionFilters,
    signal?: AbortSignal,
  ): Promise<GrammarQuestionPage> {
    const params = new URLSearchParams({
      mode: filters.mode,
      offset: String(filters.offset || 0),
      limit: String(filters.limit || 20),
    });
    if (filters.topicId) params.set("topic_id", filters.topicId);
    if (filters.subtopicId) params.set("subtopic_id", filters.subtopicId);
    if (filters.bankSetId) params.set("bank_set_id", filters.bankSetId);
    if (filters.testId) params.set("test_id", filters.testId);
    if (filters.difficultyLevel)
      params.set("difficulty_level", String(filters.difficultyLevel));
    if (filters.sourceCategory && filters.sourceCategory !== "all") {
      params.set("source_category", filters.sourceCategory);
    }
    const response = await fetch(
      `${API_BASE_URL}/grammar/questions?${params.toString()}`,
      { signal },
    );
    return parseResponse<GrammarQuestionPage>(response);
  },
};

/** Grammar activity is keyed by membership, not the underlying shared question. */
export function saveGrammarAnswer(
  attemptId: string,
  question: Pick<GrammarQuestion, "membership_id">,
  selectedAnswer: string,
) {
  return api("/user-question-activity/batch", {
    method: "POST",
    body: JSON.stringify({
      attemptId,
      sourceType: "grammar",
      answeredAt: new Date().toISOString(),
      answers: [{ questionId: question.membership_id, selectedAnswer }],
    }),
  });
}

/** Web rule: a topic opens its in-book questions when it has any, else the supplementary ones. */
export function defaultSourceCategory(
  topic?: Pick<GrammarTopic, "book_question_count"> | null,
): "book" | "supplementary" {
  return (topic?.book_question_count ?? 0) > 0 ? "book" : "supplementary";
}

/** Runner parameters (strings, for router params) to open a topic / subtopic. */
export function topicParams(
  topic: Pick<GrammarTopic, "id" | "book_question_count">,
  options: {
    subtopicId?: string;
    sourceCategory?: "book" | "supplementary";
  } = {},
): Record<string, string> {
  const out: Record<string, string> = {
    mode: "topic",
    topicId: topic.id,
    sourceCategory: options.sourceCategory ?? defaultSourceCategory(topic),
  };
  if (options.subtopicId) out.subtopicId = options.subtopicId;
  return out;
}

export interface GrammarVocabularyEntry {
  word: string;
  partOfSpeech: string;
  meaning: string;
}

/** Same parsing as the web page: "word (pos): meaning" lines or ";"-separated items. */
export function parseGrammarVocabulary(
  value?: string | null,
): GrammarVocabularyEntry[] {
  if (!value || value === "None") return [];
  return value
    .split(/\r?\n+|;+/)
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .map((line) => {
      const clean = line.replace(/[.;]+$/, "").trim();
      const matched = clean.match(
        /^(.+?)(?:\s*\(([^)]+)\))?\s*(?:~|:|=|\s+[-–—]\s+)\s*(.+)$/,
      );
      if (matched)
        return {
          word: matched[1].trim(),
          partOfSpeech: (matched[2] || "").trim(),
          meaning: matched[3].replace(/[.;]+$/, "").trim(),
        };
      const withPos = clean.match(/^(.+?)\s*\(([^)]+)\)$/);
      if (withPos)
        return {
          word: withPos[1].trim(),
          partOfSpeech: withPos[2].trim(),
          meaning: "",
        };
      return { word: clean, partOfSpeech: "", meaning: "" };
    });
}

export interface AnswerTranslationEntry {
  letter: string;
  word?: string;
  partOfSpeech?: string;
  meaning: string;
}

/** "(A) word (pos): meaning" lines of `answer_translation_vi`, as on web. */
export function parseAnswerTranslations(
  value?: string | null,
): AnswerTranslationEntry[] {
  if (!value || value === "None") return [];
  return value
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, index) => {
      const withLetter = line.match(/^(?:\(([A-D])\)|([A-D])[.:)])\s*(.*)$/i);
      let letter = ["A", "B", "C", "D"][index] || "";
      let rest = line;
      if (withLetter) {
        letter = (withLetter[1] || withLetter[2]).toUpperCase();
        rest = withLetter[3];
      }
      const detailed = rest.match(/^(.+?)\s*\(([^)]+)\)\s*:\s*(.+)$/);
      if (detailed)
        return {
          letter,
          word: detailed[1].trim(),
          partOfSpeech: detailed[2].trim(),
          meaning: detailed[3].trim(),
        };
      const simple = rest.match(/^(.+?)\s*:\s*(.+)$/);
      if (simple)
        return { letter, word: simple[1].trim(), meaning: simple[2].trim() };
      return { letter, meaning: rest };
    });
}
