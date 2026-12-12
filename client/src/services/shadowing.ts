import { API_BASE_URL, sessionService } from './backend';

/** Same host/scheme logic as the voice socket, path `/listening/shadow/ws`. */
export const getShadowSocketUrl = () => `${API_BASE_URL.replace(/^http/, 'ws')}/listening/shadow/ws`;

export const getShadowToken = () => sessionService.getToken();

/** Messages the server relay sends to the browser (see docs/agents/shadowing.md section 1). */
export type ShadowServerMessage =
  | { type: 'ready' }
  | { type: 'partial'; cursor: number; heard?: string; words: Array<{ i: number; word: string; state: string; score?: number | null }> }
  | {
      type: 'final';
      score: number;
      duration?: number;
      heard?: string;
      words: Array<{
        i: number;
        word: string;
        state: string;
        score?: number | null;
        tip?: string;
        phonemes?: Array<{ expected: string; heard: string; ok: boolean }>;
      }>;
    }
  | { type: 'timeout' }
  | { type: 'error'; message?: string; code?: string };
