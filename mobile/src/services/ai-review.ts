import { api, errorMessage } from "../core/api";
import type { AiReview } from "./ai-types";

/** `POST /ai/review`: the local AI reads the last 30 days of practice (flag `ai_voice`). */
export const aiReviewApi = {
  review: () => api<AiReview>("/ai/review", { method: "POST" }),
};

const statusOf = (error: unknown) =>
  typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status: unknown }).status)
    : 0;

/** Learner-friendly Vietnamese text for the review errors the server can return. */
export function aiReviewErrorMessage(error: unknown): string {
  const status = statusOf(error);
  if (status === 422)
    return "Bạn chưa làm câu nào trong 30 ngày qua để AI nhận xét. Hãy luyện thêm vài câu rồi thử lại nhé.";
  if (status === 403) return "Tính năng AI chưa được mở cho tài khoản của bạn.";
  if (status === 503 || status === 502 || status === 504)
    return "Trợ lý AI đang tạm nghỉ. Bạn thử lại sau ít phút nhé.";
  if (status === 429)
    return "Bạn vừa nhờ AI nhiều lần. Đợi một chút rồi thử lại nhé.";
  if (status >= 500) return "AI chưa nhận xét được, hãy thử lại.";
  return errorMessage(error);
}
