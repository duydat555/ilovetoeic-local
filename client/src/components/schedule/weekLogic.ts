// Pure date helpers for the timetable. No imports, so plain Node can unit-test them.

export interface TimedSession {
  date: string;
  startTime: string;
  minutes: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

export const toIsoDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseIso = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const addDays = (date: Date | string, days: number): Date => {
  const base = typeof date === 'string' ? parseIso(date) : date;
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
};

/** Monday-based start of week, local time. */
export const startOfWeek = (date: Date): Date => {
  const offset = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
};

export const weekDays = (startIso: string): string[] =>
  Array.from({ length: 7 }, (_, i) => toIsoDate(addDays(startIso, i)));

export const formatTime = (time: string): string => {
  const [h, m] = time.split(':');
  return `${pad(Number(h) || 0)}:${pad(Number(m) || 0)}`;
};

export const minutesToText = (minutes: number): string => {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h} giờ ${m} phút`;
  if (h) return `${h} giờ`;
  return `${m} phút`;
};

const toMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const sessionEnd = (startTime: string, minutes: number): string => {
  const total = Math.min(24 * 60 - 1, toMinutes(startTime) + minutes);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

export const overlaps = (a: TimedSession, b: TimedSession): boolean => {
  if (a.date !== b.date) return false;
  const aStart = toMinutes(a.startTime);
  const bStart = toMinutes(b.startTime);
  return aStart < bStart + b.minutes && bStart < aStart + a.minutes;
};

export const groupByDate = <T extends TimedSession>(sessions: T[]): Record<string, T[]> => {
  const out: Record<string, T[]> = {};
  for (const s of sessions) (out[s.date] ||= []).push(s);
  for (const key of Object.keys(out)) out[key].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
  return out;
};

export const isToday = (iso: string, now: Date = new Date()): boolean => iso === toIsoDate(now);

export const weekLabel = (startIso: string): string => {
  const start = parseIso(startIso);
  const end = addDays(start, 6);
  const dm = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return `${dm(start)} – ${dm(end)}/${end.getFullYear()}`;
};

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const weekdayName = (iso: string): string => WEEKDAYS[parseIso(iso).getDay()];
export const dayMonth = (iso: string): string => {
  const d = parseIso(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};
