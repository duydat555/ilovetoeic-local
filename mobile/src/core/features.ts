import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useSession } from "./session";
export type FeatureKey =
  | "dashboard"
  | "mock_test"
  | "vocabulary"
  | "grammar"
  | "listening"
  | "ranking"
  | "arena"
  | "ai_voice"
  | "profile"
  | "settings"
  | "feedback"
  | "history";
const publicFeatures = new Set<FeatureKey>([
  "dashboard",
  "mock_test",
  "vocabulary",
  "profile",
  "settings",
]);
export function useFeatureFlags() {
  const { user } = useSession();
  const query = useQuery({
    queryKey: ["features", user?.id],
    queryFn: () =>
      api<{ data: { flags: Partial<Record<FeatureKey, boolean>> } }>(
        "/features/effective",
      ),
    enabled: !!user,
  });
  return {
    loading: !!user && query.isPending,
    error: query.error,
    refetch: query.refetch,
    allowed: (key: FeatureKey) =>
      ["dashboard", "profile", "settings"].includes(key) ||
      (!user
        ? publicFeatures.has(key)
        : query.data?.data?.flags?.[key] === true),
  };
}

const routeFeatures: Record<string, FeatureKey> = {
  "/practice-levels": "mock_test",
  "/part-status": "mock_test",
  "/test-setup": "mock_test",
  "/grammar": "grammar",
  "/grammar-runner": "grammar",
  "/listening": "listening",
  "/listening-lesson": "listening",
  "/listening-notes": "listening",
  "/arena": "arena",
  "/arena-match": "arena",
  "/ranking": "ranking",
  "/assistant": "ai_voice",
  "/voice-conversation": "ai_voice",
  "/ai-flashcards": "ai_voice",
  "/schedule": "ai_voice",
  "/vocabulary-library": "vocabulary",
  "/vocabulary-notebook": "vocabulary",
  "/vocabulary-topic": "vocabulary",
  "/vocabulary-study": "vocabulary",
  "/vocabulary-quiz": "vocabulary",
  "/vocabulary-match": "vocabulary",
  "/vocabulary-bulk-add": "vocabulary",
  "/flashcards": "vocabulary",
  "/word": "vocabulary",
  "/history": "history",
  // Web shows results under the mock-test guard (`/results`).
  "/attempt-review": "mock_test",
  "/exam": "mock_test",
  "/practice-runner": "mock_test",
  "/wrong-questions": "mock_test",
  "/placement": "mock_test",
  "/feedback": "feedback",
};
export function featureForPath(path: string) {
  return routeFeatures[path];
}
