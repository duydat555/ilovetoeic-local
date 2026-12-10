import {
  API_URL as API_BASE_URL,
  api as authFetch,
  getApiToken,
} from "../core/api";
import { ApiError } from "../../../packages/shared/src/http";
import { fetch } from "expo/fetch";
import { createNdjsonParser } from "./ndjson";
const sessionService = { getToken: getApiToken };

export interface AssistantSource {
  id: string | number;
  text: string;
}

export interface PlanSession {
  date: string;
  weekday?: number;
  startTime: string;
  minutes: number;
  activity: string;
  part?: number | null;
  level?: number | null;
  title: string;
  note?: string;
}

export interface AssistantPlan {
  title: string;
  summary: string;
  weeks: number;
  startDate: string;
  endDate: string;
  sessions: PlanSession[];
  warnings: string[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  turns: number;
  createdAt: string;
  updatedAt: string;
}
export interface StoredMessage {
  id: string | number;
  role: "user" | "assistant";
  content: string;
}
export interface ConversationDetail {
  id: string;
  title: string;
  createdAt: string;
  messages: StoredMessage[];
}

export type ChatEvent =
  | {
      type: "meta";
      conversationId: string;
      title: string;
      sources: AssistantSource[];
    }
  | { type: "delta"; text: string }
  | { type: "status"; stage: string }
  | { type: "plan"; plan: AssistantPlan }
  | { type: "done"; messageId?: string | number }
  | { type: "error"; message: string };

export class ChatHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ChatHttpError";
    this.status = status;
  }
}

interface StreamArgs {
  conversationId?: string | null;
  message: string;
  signal?: AbortSignal;
  onEvent: (event: ChatEvent) => void;
}

const isEvent = (value: unknown): value is ChatEvent =>
  !!value && typeof (value as { type?: unknown }).type === "string";

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const assistantService = {
  async streamChat({
    conversationId,
    message,
    signal,
    onEvent,
  }: StreamArgs): Promise<void> {
    const headers = new Headers({
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    });
    const token = sessionService.getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(`${API_BASE_URL}/ai/assistant/chat`, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify(
        conversationId
          ? { conversation_id: conversationId, message }
          : { message },
      ),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        detail?: unknown;
      } | null;
      const detail = typeof body?.detail === "string" ? body.detail : "";
      throw new ChatHttpError(detail, response.status);
    }
    if (!response.body) throw new ChatHttpError("", 0);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createNdjsonParser((value) => {
      if (isEvent(value)) onEvent(value);
    });
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.push(decoder.decode());
      parser.flush();
    } finally {
      reader.releaseLock?.();
    }
  },

  list: async () =>
    (
      await authFetch<{ success: boolean; data: ConversationSummary[] }>(
        "/ai/assistant/conversations",
      )
    ).data,
  get: async (id: string) =>
    (
      await authFetch<{ success: boolean; data: ConversationDetail }>(
        `/ai/assistant/conversations/${encodeURIComponent(id)}`,
      )
    ).data,
  rename: async (id: string, title: string) =>
    (
      await authFetch<{
        success: boolean;
        data: { id: string; title: string };
      }>(
        `/ai/assistant/conversations/${encodeURIComponent(id)}`,
        json("PATCH", { title }),
      )
    ).data,
  remove: (id: string) =>
    authFetch<{ success: boolean }>(
      `/ai/assistant/conversations/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),

  /** Speech to text for the chat box: raw 16 kHz mono PCM16, at most 60 s. */
  async transcribe(
    pcm: ArrayBuffer,
    language: "auto" | "en" | "vi" = "auto",
    signal?: AbortSignal,
  ): Promise<{ text: string; language: string }> {
    const headers = new Headers({ "Content-Type": "application/octet-stream" });
    const token = sessionService.getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    let response: Response;
    try {
      response = await fetch(
        `${API_BASE_URL}/ai/assistant/transcribe?language=${encodeURIComponent(language)}`,
        { method: "POST", headers, body: pcm, signal },
      );
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") throw e;
      throw new ChatHttpError("", 0);
    }
    const body = (await response.json().catch(() => null)) as {
      text?: unknown;
      language?: unknown;
      detail?: unknown;
      data?: { text?: unknown; language?: unknown };
    } | null;
    if (!response.ok)
      throw new ChatHttpError(
        typeof body?.detail === "string" ? body.detail : "",
        response.status,
      );
    const data = body?.data ?? body;
    return {
      text: typeof data?.text === "string" ? data.text : "",
      language: typeof data?.language === "string" ? data.language : "",
    };
  },

  /** Saves the AI plan into the timetable. `replaceActive` archives the current plan (web default: true). */
  savePlan: (plan: AssistantPlan, replaceActive = true) =>
    authFetch<{ planId: string; sessions: number; warnings: string[] }>(
      "/schedule/plans",
      json("POST", { plan, replaceActive }),
    ),
};

export { ApiError };

/** Longest message the server accepts (`ChatRequest.message`). */
export const MAX_MESSAGE = 2000;

/** Learner-facing text for a failed chat request (same wording as the web `AssistantPage`). */
export function friendlyChatError(e: unknown): string {
  if (e instanceof ChatHttpError) {
    if (e.status === 429)
      return "Bạn đang có một câu trả lời đang chạy, hãy đợi một chút.";
    if (e.status === 404)
      return "Không tìm thấy cuộc trò chuyện này, hãy bắt đầu một cuộc mới.";
    if (e.status === 403)
      return "Tính năng này hiện chưa mở cho tài khoản của bạn.";
    if (e.status === 503)
      return "Trợ lý đang tạm nghỉ, hãy thử lại sau ít phút.";
    if (e.status === 0 || e.status >= 500)
      return "Trợ lý chưa trả lời được, hãy thử lại.";
    return e.message || "Chưa gửi được câu hỏi, hãy thử lại.";
  }
  return "Mất kết nối, hãy thử lại.";
}

/** Adds dictated text after what is already typed, capped at `maxLength`. */
export function appendTranscript(
  current: string,
  text: string,
  maxLength = MAX_MESSAGE,
) {
  const add = text.trim();
  if (!add) return current;
  const base = current.replace(/\s+$/, "");
  return (base ? `${base} ${add}` : add).slice(0, maxLength);
}
