import { api } from "../core/api";

/** Server copy of an unfinished practice (`/practice-sessions/{key}`), shared
 *  with the web so a learner can continue on either device. */
export interface PracticeSession {
  sessionKey: string;
  attemptId: string;
  sourceType: "level" | "test";
  testId?: string;
  level?: number;
  partScope: string;
  currentGroupIndex: number;
  secondsSpent: number;
  answers: Record<string, string>;
  checkedGroupIds: string[];
  notes?: Record<string, string>;
  annotations?: Record<string, unknown>;
}

/** Same key as the web runner: `toeic-practice:level-{level}:{part}`. */
export const levelSessionKey = (part: number, level: number) =>
  `toeic-practice:level-${level}:${part}`;

const path = (key: string) => `/practice-sessions/${encodeURIComponent(key)}`;

export const practiceSessions = {
  get: (key: string) =>
    api<{ session: PracticeSession | null }>(path(key)).then(
      (r) => r?.session ?? null,
    ),
  save: (session: PracticeSession) =>
    api(path(session.sessionKey), {
      method: "PUT",
      body: JSON.stringify({ notes: {}, annotations: {}, ...session }),
    }),
  remove: (key: string) => api(path(key), { method: "DELETE" }),
};

export interface ActivityContext {
  attemptId: string;
  sourceType: "level" | "test";
  testId?: string;
  level?: number;
}

/** Server limit for one `/user-question-activity/batch` request. */
export const ACTIVITY_BATCH_LIMIT = 50;

/** Answers waiting to be sent while the learner practises. The server upserts
 *  by (attempt, question), so sending an answer twice is safe; a failed send
 *  keeps the answers for the next flush with the same attempt id. */
export function createActivityQueue(getContext: () => ActivityContext | null) {
  let pending: Record<string, { selectedAnswer: string; answeredAt: string }> =
    {};
  let running: Promise<boolean> | null = null;
  const flushOnce = async () => {
    const context = getContext();
    if (!context) return true;
    const entries = Object.entries(pending);
    for (
      let offset = 0;
      offset < entries.length;
      offset += ACTIVITY_BATCH_LIMIT
    ) {
      const batch = entries.slice(offset, offset + ACTIVITY_BATCH_LIMIT);
      try {
        await api("/user-question-activity/batch", {
          method: "POST",
          body: JSON.stringify({
            attemptId: context.attemptId,
            sourceType: context.sourceType,
            ...(context.sourceType === "test"
              ? { testId: context.testId }
              : { level: context.level }),
            answeredAt: batch[batch.length - 1][1].answeredAt,
            answers: batch.map(([questionId, answer]) => ({
              questionId,
              ...answer,
            })),
          }),
        });
      } catch {
        return false;
      }
      for (const [id, sent] of batch)
        if (pending[id]?.answeredAt === sent.answeredAt) delete pending[id];
    }
    return true;
  };
  return {
    add(questionId: string, selectedAnswer: string) {
      pending[questionId] = {
        selectedAnswer,
        answeredAt: new Date().toISOString(),
      };
    },
    size: () => Object.keys(pending).length,
    clear() {
      pending = {};
    },
    flush(): Promise<boolean> {
      if (running) return running;
      running = flushOnce().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
