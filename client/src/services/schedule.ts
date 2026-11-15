import { API_BASE_URL, authFetch, sessionService } from './backend';

export type ActivityKey =
  | 'practice_level' | 'mock_test' | 'listening' | 'vocabulary' | 'flashcards'
  | 'grammar' | 'speaking' | 'writing' | 'voice' | 'custom';
export type SessionStatus = 'planned' | 'done' | 'skipped';

export interface ScheduleSession {
  id: number;
  planId: number | null;
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  activityLabel: string;
  part: number | null;
  level: number | null;
  title: string;
  note: string;
  status: SessionStatus;
  autoCompleted: boolean;
  link: string;
}

export interface SessionInput {
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  part?: number | null;
  level?: number | null;
  title: string;
  note: string;
}

export interface ActivePlan {
  id: number;
  title: string;
  goal: string;
  summary: string;
  startDate: string;
  endDate: string;
  source: string;
}

export interface WeekData {
  start: string;
  end: string;
  sessions: ScheduleSession[];
  completion: { done: number; total: number; rate: number };
  activePlan: ActivePlan | null;
  suggestAdjust: boolean;
}

export interface SessionSnapshot {
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  part: number | null;
  level: number | null;
  title: string;
  note: string;
}

export type ChangeAction = 'move' | 'shorten' | 'extend' | 'replace' | 'remove' | 'add';

export interface AdjustChange {
  action: ChangeAction;
  sessionId: number | null;
  before: SessionSnapshot | null;
  after: SessionSnapshot | null;
  reason: string;
}

export interface AdjustPreview {
  weekStart: string;
  summary: string;
  changes: AdjustChange[];
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const scheduleService = {
  getWeek: (start: string) => authFetch<WeekData>(`/schedule/week?start=${encodeURIComponent(start)}`),
  createSession: (input: SessionInput) => authFetch<ScheduleSession>('/schedule/sessions', json('POST', input)),
  updateSession: (id: number, patch: Partial<SessionInput> & { status?: SessionStatus }) =>
    authFetch<ScheduleSession>(`/schedule/sessions/${id}`, json('PATCH', patch)),
  deleteSession: (id: number) => authFetch<{ ok: boolean }>(`/schedule/sessions/${id}`, { method: 'DELETE' }),
  adjust: (weekStart?: string) => authFetch<AdjustPreview>('/schedule/adjust', json('POST', weekStart ? { weekStart } : {})),
  applyAdjust: (changes: Array<{ action: ChangeAction; sessionId: number | null; after: SessionSnapshot | null }>) =>
    authFetch<{ applied: number }>('/schedule/adjust/apply', json('POST', { changes })),
  deletePlan: (id: number) => authFetch<{ ok: boolean }>(`/schedule/plans/${id}`, { method: 'DELETE' }),
  listPlans: () => authFetch<{ plans: ActivePlan[] }>('/schedule/plans'),

  async downloadIcs(from?: string, to?: string): Promise<void> {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const headers = new Headers();
    const token = sessionService.getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${API_BASE_URL}/schedule/export.ics?${qs.toString()}`, { headers });
    if (!response.ok) throw new Error('Không xuất được lịch học.');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ilovetoeic-lich-hoc.ics';
    link.click();
    URL.revokeObjectURL(url);
  },
};
