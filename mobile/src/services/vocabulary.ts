import type { QueryClient } from "@tanstack/react-query";
import { api } from "../core/api";
import type {
  VocabularyWord,
  WordTranslation,
} from "../../../packages/shared/src/types";
export interface SavedWord extends VocabularyWord {
  remembered: boolean;
}
/** Same default notebook topic as the web (`vocabulary.ts` DEFAULT_TOPIC). */
export const DEFAULT_TOPIC = { id: "ai", name: "Từ đã tra bằng AI" };

/** Notebook key used by the server unique index (user_id, word) and the web. */
export const wordKey = (word: string) =>
  word.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");

export function findExisting(words: SavedWord[] | undefined, word: string) {
  const key = wordKey(word);
  return key ? words?.find((w) => wordKey(w.word) === key) : undefined;
}

export const inferDifficulty = (word: string): SavedWord["difficulty"] =>
  word.length <= 7 ? "easy" : word.length <= 11 ? "medium" : "hard";

export async function getWords(): Promise<SavedWord[]> {
  const result = await api<{ data: Record<string, unknown>[] }>("/vocabulary");
  return result.data.map((w) => ({
    id: String(w.id),
    word: String(w.word || ""),
    phonetic: String(w.phonetic || ""),
    partOfSpeech: String(w.part_of_speech || ""),
    meaningVi: String(w.meaning_vi || ""),
    exampleEn: String(w.example_en || ""),
    exampleVi: String(w.example_vi || ""),
    topicId: String(w.topic_id || DEFAULT_TOPIC.id),
    topicName: String(w.topic_name || DEFAULT_TOPIC.name),
    remembered: !!w.remembered,
    bookmarked: !!w.bookmarked,
    definitionEn: String(w.definition_en || ""),
    synonyms: Array.isArray(w.synonyms) ? (w.synonyms as string[]) : [],
    personalNote: String(w.personal_note || ""),
    aiSource: w.ai_source === "local" ? "local" : "gemini",
    difficulty: (["easy", "medium", "hard"].includes(String(w.difficulty))
      ? w.difficulty
      : inferDifficulty(String(w.word || ""))) as SavedWord["difficulty"],
    createdAt: String(w.created_at || ""),
  }));
}

/** Only the fields `PUT /vocabulary/{id}` accepts (server `VocabularyPayload`). */
export function toPayload(word: VocabularyWord & { remembered?: boolean }) {
  return {
    id: word.id,
    word: word.word.trim(),
    phonetic: word.phonetic || "",
    partOfSpeech: word.partOfSpeech || "",
    meaningVi: word.meaningVi || "",
    definitionEn: word.definitionEn || "",
    exampleEn: word.exampleEn || "",
    exampleVi: word.exampleVi || "",
    synonyms: Array.isArray(word.synonyms) ? word.synonyms : [],
    personalNote: word.personalNote || "",
    aiSource: word.aiSource === "local" ? "local" : "gemini",
    topicId: word.topicId || DEFAULT_TOPIC.id,
    topicName: word.topicName || DEFAULT_TOPIC.name,
    difficulty: word.difficulty || inferDifficulty(word.word.trim()),
    remembered: !!word.remembered,
    bookmarked: word.bookmarked ?? true,
    ...(word.createdAt ? { createdAt: word.createdAt } : {}),
  };
}

export function putWord(word: SavedWord) {
  return api(`/vocabulary/${encodeURIComponent(word.id)}`, {
    method: "PUT",
    body: JSON.stringify(toPayload(word)),
  });
}

/** Server limits for the batch endpoints (`VocabularyBatchPayload`, `VocabularyDeleteBatchPayload`). */
export const BATCH_SAVE_LIMIT = 20;
export const BATCH_DELETE_LIMIT = 500;

/** `PUT /vocabulary/batch`: 1 to 20 words per call. */
export function saveWordsBatch(words: SavedWord[]) {
  if (!words.length || words.length > BATCH_SAVE_LIMIT)
    throw new RangeError("Mỗi lần chỉ lưu từ 1 đến 20 từ.");
  return api("/vocabulary/batch", {
    method: "PUT",
    body: JSON.stringify({ items: words.map(toPayload) }),
  });
}

/** `POST /vocabulary/batch-delete`: 1 to 500 ids per call. */
export function deleteWordsBatch(ids: string[]) {
  if (!ids.length || ids.length > BATCH_DELETE_LIMIT)
    throw new RangeError("Mỗi lần chỉ xóa từ 1 đến 500 từ.");
  return api("/vocabulary/batch-delete", {
    method: "POST",
    body: JSON.stringify({ word_ids: ids }),
  });
}

/**
 * Combines new content with a word already in the notebook. The server keys
 * rows on (user, word), so saving under a new ID would replace the learner's
 * remembered state, note and topic. Keep the existing ID, progress, note
 * (unless a new one is typed), topic and creation time; fill content fields
 * with the new values when they are not empty.
 */
export function mergeIntoExisting(
  existing: SavedWord,
  incoming: Partial<SavedWord>,
): SavedWord {
  const pick = (value: string | undefined, fallback: string | undefined) =>
    value && value.trim() ? value : fallback || "";
  return {
    ...existing,
    phonetic: pick(incoming.phonetic, existing.phonetic),
    partOfSpeech: pick(incoming.partOfSpeech, existing.partOfSpeech),
    meaningVi: pick(incoming.meaningVi, existing.meaningVi),
    definitionEn: pick(incoming.definitionEn, existing.definitionEn),
    exampleEn: pick(incoming.exampleEn, existing.exampleEn),
    exampleVi: pick(incoming.exampleVi, existing.exampleVi),
    synonyms: incoming.synonyms?.length
      ? incoming.synonyms
      : existing.synonyms || [],
    personalNote: pick(incoming.personalNote, existing.personalNote),
    bookmarked: true,
  };
}

/** Saves a new word, or updates the existing notebook row with the same spelling. */
export async function saveWord(
  word: SavedWord,
  notebook: SavedWord[],
): Promise<{ word: SavedWord; isDuplicate: boolean }> {
  const existing = notebook.find(
    (w) => w.id !== word.id && wordKey(w.word) === wordKey(word.word),
  );
  const target = existing ? mergeIntoExisting(existing, word) : word;
  await putWord(target);
  return { word: target, isDuplicate: !!existing };
}

export function fromTranslation(
  translation: WordTranslation,
  id: string,
  now = new Date().toISOString(),
): SavedWord {
  const word = translation.sourceText.trim();
  return {
    id,
    topicId: DEFAULT_TOPIC.id,
    topicName: DEFAULT_TOPIC.name,
    word,
    phonetic: translation.phonetic || "",
    partOfSpeech: translation.partOfSpeech || "",
    meaningVi: translation.translatedText || "",
    definitionEn: translation.definitionEn || "",
    exampleEn: translation.examples[0]?.en || "",
    exampleVi: translation.examples[0]?.vi || "",
    synonyms: translation.synonyms || [],
    personalNote: "",
    aiSource: "gemini",
    difficulty: inferDifficulty(word),
    bookmarked: true,
    remembered: false,
    createdAt: now,
  };
}

/**
 * Updates the remembered state after a study answer. When the card comes from
 * a system topic and the learner already has the same word in the notebook,
 * the notebook row (its own ID, note and topic) is updated instead.
 */
export async function markWord(
  word: SavedWord,
  remembered: boolean,
  notebook?: SavedWord[],
): Promise<SavedWord> {
  const own = notebook?.find(
    (w) => w.id !== word.id && wordKey(w.word) === wordKey(word.word),
  );
  const target = { ...(own || word), remembered };
  await putWord(target);
  return target;
}

/** `/translate` response, raw snake_case. */
export interface RawTranslation {
  source_text: string;
  translated_text: string;
  word_type?: WordTranslation["word_type"];
  phonetic?: string;
  phonetic_us?: string;
  phonetic_uk?: string;
  audio_us?: string;
  audio_uk?: string;
  part_of_speech?: string;
  definition_en?: string;
  examples?: { en: string; vi: string }[];
  synonyms?: string[];
  cached?: boolean;
}

export function mapTranslation(data: RawTranslation): WordTranslation {
  return {
    sourceText: data.source_text || "",
    translatedText: data.translated_text || "",
    phonetic: data.phonetic || "",
    phoneticUs: data.phonetic_us || "",
    phoneticUk: data.phonetic_uk || "",
    audioUs: data.audio_us || "",
    audioUk: data.audio_uk || "",
    partOfSpeech: data.part_of_speech || "",
    definitionEn: data.definition_en || "",
    examples: Array.isArray(data.examples) ? data.examples : [],
    synonyms: Array.isArray(data.synonyms) ? data.synonyms : [],
    cached: data.cached,
    aiSource: "gemini",
    word_type: data.word_type || "vocabulary",
  };
}

export async function translateWord(text: string, context = "") {
  return mapTranslation(
    await api<RawTranslation>("/translate", {
      method: "POST",
      body: JSON.stringify({
        text: text.trim(),
        context: context.trim() || "TOEIC",
        source_lang: "en",
        target_lang: "vi",
      }),
    }),
  );
}

/** Vietnamese reason when a lookup must not be saved, or null. */
export function unsavableReason(translation: WordTranslation) {
  if (translation.word_type === "proper_noun")
    return "Đây là tên riêng (người, công ty, địa danh) nên không cần lưu vào sổ tay.";
  if (translation.word_type === "invalid_selection")
    return "Đoạn bạn chọn chưa phải là một từ hoặc cụm từ. Hãy chọn lại cho đúng.";
  return null;
}

/** Friendly lookup error, with the wait time for 429 like the server's Retry-After. */
export function lookupError(error: unknown, fallback: (e: unknown) => string) {
  const status = (error as { status?: unknown } | null)?.status;
  if (error instanceof Error && typeof status === "number") {
    if (status === 429) {
      const seconds = Number(/(\d+)\s*s\b/.exec(error.message)?.[1]) || 60;
      return `Bạn đang tra hơi nhanh. Hãy đợi khoảng ${seconds} giây rồi thử lại.`;
    }
    if (status === 503) return "Từ điển đang bận. Hãy thử lại sau ít phút.";
  }
  return fallback(error);
}

/**
 * Mirrors a successful remembered update in the notebook cache. A system card
 * answered for the first time creates a new notebook row, so refetch then.
 */
export function updateNotebookCache(
  cache: QueryClient,
  userId: string | undefined,
  saved: SavedWord,
) {
  const key = ["vocabulary", userId];
  const current = cache.getQueryData<SavedWord[]>(key);
  if (current?.some((w) => w.id === saved.id))
    cache.setQueryData<SavedWord[]>(key, (prev) =>
      prev?.map((w) =>
        w.id === saved.id ? { ...w, remembered: saved.remembered } : w,
      ),
    );
  else void cache.invalidateQueries({ queryKey: key });
}
