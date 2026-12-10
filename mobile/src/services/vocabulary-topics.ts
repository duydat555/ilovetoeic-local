import { api } from "../core/api";
import { wordKey, type SavedWord } from "./vocabulary";
export interface PersonalTopic {
  id: string;
  name: string;
  icon: string;
  description: string;
  wordIds: string[];
  createdAt?: string;
  /**
   * Word keys whose topic was moved here through
   * `/vocabulary/topic-overrides` (web `vocabularyTopics.ts` wordsForTopic).
   * Read-only, never sent back to the server.
   */
  overrideWordKeys?: string[];
}
export interface TopicOverride {
  word_key: string;
  topic_id: string;
  topic_name: string;
}
/** Overrides are extra membership; a failed request must not block topics. */
export async function getTopicOverrides(): Promise<TopicOverride[]> {
  try {
    const result = await api<{ data?: TopicOverride[] }>(
      "/vocabulary/topic-overrides",
    );
    return Array.isArray(result?.data) ? result.data : [];
  } catch {
    return [];
  }
}
export async function getTopics(): Promise<PersonalTopic[]> {
  const [topics, overrides] = await Promise.all([
    api<{ data: PersonalTopic[] }>("/vocabulary/topics"),
    getTopicOverrides(),
  ]);
  const byTopic = new Map<string, string[]>();
  for (const o of overrides) {
    const key = wordKey(String(o.word_key || ""));
    if (!key || !o.topic_id) continue;
    byTopic.set(o.topic_id, [...(byTopic.get(o.topic_id) ?? []), key]);
  }
  return (topics.data ?? []).map((t) => ({
    ...t,
    wordIds: Array.isArray(t.wordIds) ? t.wordIds : [],
    overrideWordKeys: byTopic.get(t.id) ?? [],
  }));
}
export function topicWords(topic: PersonalTopic, words: SavedWord[]) {
  const ids = new Set(topic.wordIds);
  const keys = new Set(topic.overrideWordKeys ?? []);
  return words.filter(
    (w) => ids.has(w.id) || w.topicId === topic.id || keys.has(wordKey(w.word)),
  );
}
export function saveTopic(topic: PersonalTopic) {
  return api(`/vocabulary/topics/${encodeURIComponent(topic.id)}`, {
    method: "PUT",
    body: JSON.stringify({
      id: topic.id,
      name: topic.name,
      icon: topic.icon,
      description: topic.description,
      wordIds: [...new Set(topic.wordIds)],
      ...(topic.createdAt ? { createdAt: topic.createdAt } : {}),
    }),
  });
}
export function deleteTopic(id: string) {
  return api(`/vocabulary/topics/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
