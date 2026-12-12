import { API_BASE_URL, ApiError, authFetch, sessionService } from './backend';
import { createNdjsonParser } from '@/components/assistant/ndjson';

export interface AssistantSource { id: string | number; text: string }

export interface PlanSession {
  date: string;
  weekday?: string;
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

export interface ConversationSummary { id: string; title: string; turns: number; createdAt: string; updatedAt: string }
export interface StoredMessage { id: string | number; role: 'user' | 'assistant'; content: string }
export interface ConversationDetail { id: string; title: string; createdAt: string; messages: StoredMessage[] }

export type ChatEvent =
  | { type: 'meta'; conversationId: string; title: string; sources: AssistantSource[] }
  | { type: 'delta'; text: string }
  | { type: 'status'; stage: string }
  | { type: 'plan'; plan: AssistantPlan }
  | { type: 'done'; messageId?: string | number }
  | { type: 'error'; message: string };

export class ChatHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ChatHttpError';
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
  !!value && typeof (value as { type?: unknown }).type === 'string';

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const assistantService = {
  async streamChat({ conversationId, message, signal, onEvent }: StreamArgs): Promise<void> {
    const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'application/x-ndjson' });
    const token = sessionService.getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${API_BASE_URL}/ai/assistant/chat`, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify(conversationId ? { conversation_id: conversationId, message } : { message }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: unknown } | null;
      const detail = typeof body?.detail === 'string' ? body.detail : '';
      throw new ChatHttpError(detail, response.status);
    }
    if (!response.body) throw new ChatHttpError('', 0);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createNdjsonParser((value) => { if (isEvent(value)) onEvent(value); });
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

  list: async () => (await authFetch<{ success: boolean; data: ConversationSummary[] }>('/ai/assistant/conversations')).data,
  get: async (id: string) =>
    (await authFetch<{ success: boolean; data: ConversationDetail }>(`/ai/assistant/conversations/${encodeURIComponent(id)}`)).data,
  rename: async (id: string, title: string) =>
    (await authFetch<{ success: boolean; data: { id: string; title: string } }>(
      `/ai/assistant/conversations/${encodeURIComponent(id)}`, json('PATCH', { title }))).data,
  remove: (id: string) =>
    authFetch<{ success: boolean }>(`/ai/assistant/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /** Speech to text for the chat box: raw 16 kHz mono PCM16, at most 60 s. */
  async transcribe(pcm: ArrayBuffer, language: 'auto' | 'en' | 'vi' = 'auto', signal?: AbortSignal): Promise<{ text: string; language: string }> {
    const headers = new Headers({ 'Content-Type': 'application/octet-stream' });
    const token = sessionService.getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/ai/assistant/transcribe?language=${encodeURIComponent(language)}`, { method: 'POST', headers, body: pcm, signal });
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') throw e;
      throw new ChatHttpError('', 0);
    }
    const body = await response.json().catch(() => null) as { text?: unknown; language?: unknown; detail?: unknown; data?: { text?: unknown; language?: unknown } } | null;
    if (!response.ok) throw new ChatHttpError(typeof body?.detail === 'string' ? body.detail : '', response.status);
    const data = body?.data ?? body;
    return { text: typeof data?.text === 'string' ? data.text : '', language: typeof data?.language === 'string' ? data.language : '' };
  },

  savePlan: (plan: AssistantPlan, replaceActive: boolean) =>
    authFetch<{ planId: number; sessions: number; warnings: string[] }>('/schedule/plans', json('POST', { plan, replaceActive })),
};

export { ApiError };
