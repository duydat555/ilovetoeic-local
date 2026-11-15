import type { ActivityKey, ChangeAction, SessionSnapshot } from '@/services/schedule';
import { minutesToText, sessionEnd, formatTime, dayMonth, weekdayName } from './weekLogic';

export const ACTIVITY_OPTIONS: Array<{ value: ActivityKey; label: string }> = [
  { value: 'practice_level', label: 'Luyện theo Level' },
  { value: 'mock_test', label: 'Thi thử' },
  { value: 'listening', label: 'Luyện nghe' },
  { value: 'vocabulary', label: 'Từ vựng' },
  { value: 'flashcards', label: 'Thẻ ôn câu sai' },
  { value: 'grammar', label: 'Ngữ pháp' },
  { value: 'speaking', label: 'Luyện nói' },
  { value: 'writing', label: 'Luyện viết' },
  { value: 'voice', label: 'Trò chuyện AI' },
  { value: 'custom', label: 'Tự đặt' },
];

export const activityLabel = (key: string): string =>
  ACTIVITY_OPTIONS.find((o) => o.value === key)?.label ?? 'Buổi học';

export const ACTIVITY_COLORS: Record<ActivityKey, string> = {
  practice_level: 'bg-sky-50 text-sky-800 dark:bg-sky-500/10 dark:text-sky-200',
  mock_test: 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200',
  listening: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-200',
  vocabulary: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200',
  flashcards: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200',
  grammar: 'bg-violet-50 text-violet-800 dark:bg-violet-500/10 dark:text-violet-200',
  speaking: 'bg-teal-50 text-teal-800 dark:bg-teal-500/10 dark:text-teal-200',
  writing: 'bg-orange-50 text-orange-800 dark:bg-orange-500/10 dark:text-orange-200',
  voice: 'bg-cyan-50 text-cyan-800 dark:bg-cyan-500/10 dark:text-cyan-200',
  custom: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-200',
};

export const colorFor = (key: string): string => ACTIVITY_COLORS[key as ActivityKey] ?? ACTIVITY_COLORS.custom;

export const ACTION_LABELS: Record<ChangeAction, string> = {
  move: 'Dời lịch',
  shorten: 'Rút ngắn',
  extend: 'Kéo dài',
  replace: 'Thay buổi',
  remove: 'Bỏ buổi',
  add: 'Thêm buổi',
};

export const describeSnapshot = (s: SessionSnapshot): string => {
  const title = s.title || activityLabel(s.activity);
  return `${title} · ${weekdayName(s.date)} ${dayMonth(s.date)}, ${formatTime(s.startTime)}–${sessionEnd(s.startTime, s.minutes)} (${minutesToText(s.minutes)})`;
};
