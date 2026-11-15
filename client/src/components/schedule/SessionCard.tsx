import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ScheduleSession } from '@/services/schedule';
import { colorFor } from './scheduleMeta';
import { formatTime, minutesToText, sessionEnd } from './weekLogic';

interface Props {
  session: ScheduleSession;
  onOpen: (session: ScheduleSession) => void;
  compact?: boolean;
}

export const SessionCard: React.FC<Props> = ({ session, onOpen, compact = false }) => {
  const done = session.status === 'done';
  const skipped = session.status === 'skipped';
  return (
    <button
      type="button"
      onClick={() => onOpen(session)}
      aria-label={`${session.title}, ${formatTime(session.startTime)}, ${session.activityLabel}`}
      className={cn(
        'group w-full rounded-xl border border-line bg-surface p-3 text-left transition hover:border-brand-300 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        (done || skipped) && 'opacity-70',
      )}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-content-muted">
        <span className="whitespace-nowrap">{formatTime(session.startTime)}–{sessionEnd(session.startTime, session.minutes)}</span>
        {done && <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-label="Đã học" />}
      </div>
      <p className={cn('mt-1 break-words text-sm font-bold leading-snug', skipped && 'line-through')}>{session.title}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', colorFor(session.activity))}>{session.activityLabel}</span>
        {!compact && <span className="text-[11px] font-semibold text-content-muted">{minutesToText(session.minutes)}</span>}
        {skipped && <span className="text-[11px] font-semibold text-content-muted">Đã bỏ qua</span>}
        {session.autoCompleted && (
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-bold text-content-muted">Tự ghi nhận</span>
        )}
      </div>
    </button>
  );
};
