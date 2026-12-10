import { api } from "../core/api";
import type {
  ListeningSet,
  ListeningSentence,
  UserListeningProgress,
  ListeningSummary,
  ListeningNote,
} from "../../../packages/shared/src/types";
import {
  buildMixQuery,
  buildSetsQuery,
  type SetsParams,
} from "../features/listening-library";
import type { ProgressBody } from "../../../packages/shared/src/listening-modes";
export type Lesson = {
  set: ListeningSet;
  sentences: ListeningSentence[];
  progress: Record<string, UserListeningProgress>;
};
export type ListeningStatus = "all" | "learning" | "new" | "done" | "review";
export type ListeningSort = "suggested" | "recent" | "difficulty" | "title";
export type SetsQuery = SetsParams;
export type ListeningCategory = { id: string; name: string; set_count: number };
export type ListeningTest = {
  testNumber: number;
  title: string;
  setCount: number;
  completedSets?: number;
  completionRate?: number;
};
export type ProgressResult = {
  success: boolean;
  completedCount?: number;
  completionRate?: number;
  /** XP just added (shadowing only; 0 when already counted today). */
  xp?: number;
};
export type SentenceVocabItem = {
  term: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  kind: "word" | "phrase";
};
const setPath = (id: string) => "/listening/sets/" + encodeURIComponent(id);
const post = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});
export const listeningNative = {
  sets: (query: SetsQuery) =>
    api<{ sets: ListeningSet[]; totalPages: number; total: number }>(
      `/listening/sets?${buildSetsQuery(query)}`,
    ),
  categories: () =>
    api<{ categories: ListeningCategory[] }>("/listening/categories"),
  testsSummary: () =>
    api<{ tests: ListeningTest[] }>("/listening/tests-summary"),
  mixRandom: (excludeIds: string[]) =>
    api<{ sets: ListeningSet[] }>(
      `/listening/mix-random?${buildMixQuery(excludeIds)}`,
    ),
  detail: (id: string) => api<Lesson>(setPath(id)),
  summary: () => api<ListeningSummary>("/listening/summary"),
  notes: (id: string) =>
    api<{ notes: ListeningNote[] }>(setPath(id) + "/notes"),
  addNote: (
    id: string,
    body: { sentence_id?: string; word: string; note: string },
  ) => api<{ note: ListeningNote }>(setPath(id) + "/notes", post(body)),
  /** Body must match the server `ProgressUpdateRequest` (snake_case). */
  saveProgress: (body: ProgressBody) =>
    api<ProgressResult>("/listening/progress", post(body)),
  /** Clears one mode of the set (notes are kept by the server). */
  resetMode: (id: string, mode: string) =>
    api<{ success: boolean }>(
      `${setPath(id)}/progress?mode=${encodeURIComponent(mode)}`,
      { method: "DELETE" },
    ),
  sentenceVocab: (sentenceId: string) =>
    api<{ items: SentenceVocabItem[] }>(
      "/listening/sentence-vocab",
      post({ sentenceId }),
    ),
};
