import { api as authFetch } from "../core/api";
import type { VocabularyWord } from "../../../packages/shared/src/types";
import type { SavedWord } from "./vocabulary";

export interface SystemVocabularySet {
  id: string;
  name: string;
  description: string;
  cover_url: string;
  category: "toeic" | "ielts" | "oxford" | "general" | "other";
  source: string;
  total_tests: number;
  total_words: number;
  order_index: number;
  visibility: string;
  created_at?: string;
  topics?: SystemVocabularyTopic[];
}

export interface SystemVocabularyTopic {
  id: string;
  set_id: string;
  name: string;
  order_index: number;
  total_words: number;
  created_at?: string;
  set_name?: string;
  set_cover_url?: string;
}

export const systemVocabularyService = {
  async getSets(
    category?: string,
    search?: string,
  ): Promise<SystemVocabularySet[]> {
    const params = new URLSearchParams();
    if (category && category !== "all") params.set("category", category);
    if (search && search.trim()) params.set("q", search.trim());
    const query = params.toString() ? `?${params.toString()}` : "";
    const res = await authFetch<{ data: SystemVocabularySet[] }>(
      `/vocabulary/sets${query}`,
    );
    return res.data || [];
  },

  async getSetDetail(setId: string): Promise<SystemVocabularySet> {
    const res = await authFetch<{ data: SystemVocabularySet }>(
      `/vocabulary/sets/${encodeURIComponent(setId)}`,
    );
    return res.data;
  },

  async getTopicDetail(topicId: string): Promise<SystemVocabularyTopic> {
    const res = await authFetch<{ data: SystemVocabularyTopic }>(
      `/vocabulary/topics/${encodeURIComponent(topicId)}`,
    );
    return res.data;
  },

  /** `?category=` tabs on the library, matching the web set categories. */
  categories: [
    { key: "all", label: "Tất cả" },
    { key: "toeic", label: "TOEIC" },
    { key: "ielts", label: "IELTS" },
    { key: "oxford", label: "Oxford" },
    { key: "general", label: "Thông dụng" },
    { key: "other", label: "Khác" },
  ] as const,

  async getTopicWords(
    topicId: string,
  ): Promise<{ words: VocabularyWord[]; total: number; topicName: string }> {
    const res = await authFetch<{
      data: VocabularyWord[];
      total: number;
      topicName: string;
    }>(`/vocabulary/topics/${encodeURIComponent(topicId)}/words`);
    return {
      words: res.data || [],
      total: res.total || 0,
      topicName: res.topicName || "Chủ đề từ vựng",
    };
  },

  async bookmarkWord(
    wordId: string,
  ): Promise<{ success: boolean; bookmarked: boolean }> {
    const res = await authFetch<{ success: boolean; bookmarked: boolean }>(
      `/vocabulary/words/${encodeURIComponent(wordId)}/bookmark`,
      { method: "POST" },
    );
    return res;
  },
};

/**
 * System topic words as study cards. IDs stay the system word IDs, so a first
 * answer creates the notebook row like the web (`PUT /vocabulary/{id}`).
 */
export function systemDeck(words: VocabularyWord[]): SavedWord[] {
  return words.map((w) => ({
    ...w,
    id: String(w.id),
    word: String(w.word || ""),
    meaningVi: String(w.meaningVi || ""),
    phonetic: w.phonetic || "",
    partOfSpeech: w.partOfSpeech || "",
    exampleEn: w.exampleEn || "",
    exampleVi: w.exampleVi || "",
    remembered: !!w.remembered,
    bookmarked: !!w.bookmarked,
    personalNote: "",
    aiSource: "gemini",
  }));
}
