import { api } from "../core/api";

export interface AiExplanation {
  explanation: string;
  why_wrong?: string[];
  tip?: string;
  cached?: boolean;
}
export interface PartRecommendation {
  part: number;
  level: number;
  mastery: number | null;
  answered: number;
  reason: string;
}
export interface Recommendations {
  items: PartRecommendation[];
  focus: PartRecommendation | null;
  answered: number;
}

export const aiLearning = {
  /** `selected` is "" when the learner skipped the question. */
  explain: (questionId: string, selected: string) =>
    api<AiExplanation>("/ai/explain", {
      method: "POST",
      body: JSON.stringify({ question_id: questionId, selected }),
    }),
  recommendations: () => api<Recommendations>("/ai/recommendations"),
};
