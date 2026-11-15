import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarDays, CheckCircle2, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AssistantPlan, PlanSession } from '@/services/assistant';
import { assistantService } from '@/services/assistant';
import { colorFor, activityLabel } from '@/components/schedule/scheduleMeta';
import { dayMonth, formatTime, minutesToText, parseIso, weekdayName } from '@/components/schedule/weekLogic';

interface Props {
  plan: AssistantPlan;
  state: 'open' | 'saved' | 'dismissed';
  onStateChange: (s: 'open' | 'saved' | 'dismissed') => void;
}

interface Row { key: number; session: PlanSession }

const dayDiff = (a: string, b: string) => Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / 86400000);

export function groupPlan(sessions: Row[], startDate: string) {
  const weeks = new Map<number, Map<string, Row[]>>();
  [...sessions]
    .sort((a, b) => (a.session.date + a.session.startTime).localeCompare(b.session.date + b.session.startTime))
    .forEach((row) => {
      const w = Math.max(0, Math.floor(dayDiff(startDate, row.session.date) / 7)) + 1;
      if (!weeks.has(w)) weeks.set(w, new Map());
      const days = weeks.get(w)!;
      if (!days.has(row.session.date)) days.set(row.session.date, []);
      days.get(row.session.date)!.push(row);
    });
  return [...weeks.entries()].sort((a, b) => a[0] - b[0]);
}

export const PlanCard: React.FC<Props> = ({ plan, state, onStateChange }) => {
  const [rows, setRows] = useState<Row[]>(() => plan.sessions.map((session, key) => ({ key, session })));
  const [replaceActive, setReplaceActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedCount, setSavedCount] = useState(0);

  const grouped = useMemo(() => groupPlan(rows, plan.startDate), [rows, plan.startDate]);

  const save = async () => {
    if (saving || rows.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const res = await assistantService.savePlan({ ...plan, sessions: rows.map((r) => r.session) }, replaceActive);
      setSavedCount(res.sessions ?? rows.length);
      onStateChange('saved');
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Chưa lưu được thời khóa biểu, hãy thử lại.');
    } finally {
      setSaving(false);
    }
  };

  if (state === 'dismissed') {
    return <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-content-muted">Bạn đã bỏ qua kế hoạch “{plan.title}”.</p>;
  }

  if (state === 'saved') {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
        <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm font-semibold">Đã thêm {savedCount} buổi học vào thời khóa biểu của bạn.</p>
        <Button asChild size="sm" variant="outline" className="bg-surface"><Link to="/schedule"><CalendarDays />Mở thời khóa biểu</Link></Button>
      </div>
    );
  }

  return (
    <section aria-label="Kế hoạch đề xuất" className="mt-3 overflow-hidden rounded-3xl border border-line bg-surface shadow-xs">
      <header className="border-b border-line px-4 py-4 sm:px-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-content-muted">Kế hoạch đề xuất</p>
        <h3 className="mt-1 text-base font-black leading-snug text-content sm:text-lg">{plan.title}</h3>
        {plan.summary && <p className="mt-1.5 text-sm leading-relaxed text-content-muted">{plan.summary}</p>}
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold text-content">
          <span className="rounded-full bg-surface-elevated px-2.5 py-1">{plan.weeks} tuần</span>
          <span className="rounded-full bg-surface-elevated px-2.5 py-1">{dayMonth(plan.startDate)} – {dayMonth(plan.endDate)}</span>
          <span className="rounded-full bg-surface-elevated px-2.5 py-1">{rows.length} buổi học</span>
        </div>
        {plan.warnings?.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs leading-relaxed text-content-muted">
            {plan.warnings.map((w, i) => <li key={i} className="flex gap-2"><span aria-hidden="true">•</span><span>{w}</span></li>)}
          </ul>
        )}
      </header>

      <div className="max-h-[26rem] overflow-y-auto px-4 py-3 sm:px-5">
        {grouped.length === 0 ? (
          <p className="py-4 text-center text-sm text-content-muted">Bạn đã bỏ hết các buổi học trong kế hoạch này.</p>
        ) : grouped.map(([week, days]) => (
          <div key={week} className="mb-4 last:mb-1">
            <h4 className="sticky top-0 z-[1] -mx-1 bg-surface px-1 pb-1.5 pt-1 text-xs font-black uppercase tracking-wider text-content-muted">Tuần {week}</h4>
            <div className="space-y-2.5">
              {[...days.entries()].map(([date, list]) => (
                <div key={date} className="grid gap-1.5 sm:grid-cols-[5rem_1fr] sm:gap-3">
                  <div className="flex items-baseline gap-2 pt-1.5 sm:block">
                    <p className="text-sm font-extrabold leading-none text-content">{weekdayName(date)}</p>
                    <p className="text-[11px] font-semibold text-content-muted sm:mt-1">{dayMonth(date)}</p>
                  </div>
                  <ul className="space-y-1.5">
                    {list.map(({ key, session: s }) => (
                      <li key={key} className="flex items-start gap-2 rounded-xl border border-line bg-canvas/50 py-2 pl-3 pr-1.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-xs font-extrabold tabular-nums text-content">{formatTime(s.startTime)}</span>
                            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', colorFor(s.activity))}>{activityLabel(s.activity)}</span>
                            <span className="text-[11px] font-semibold text-content-muted">{minutesToText(s.minutes)}</span>
                          </div>
                          <p className="mt-1 text-sm font-semibold leading-snug text-content">{s.title}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRows((r) => r.filter((x) => x.key !== key))}
                          aria-label={`Bỏ buổi ${s.title}`}
                          className="grid size-8 shrink-0 place-items-center rounded-lg text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <X className="size-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <footer className="space-y-3 border-t border-line bg-surface-elevated/40 px-4 py-3.5 sm:px-5">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-content">
          <input type="checkbox" checked={replaceActive} onChange={(e) => setReplaceActive(e.target.checked)} className="size-4 rounded border-line accent-brand-600" />
          Thay thế kế hoạch đang dùng
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void save()} disabled={saving || rows.length === 0} className="w-full sm:w-auto">
            {saving ? <Loader2 className="animate-spin" /> : <CalendarCheck />}Thêm vào thời khóa biểu
          </Button>
          <Button variant="outline" className="w-full sm:w-auto" onClick={() => onStateChange('dismissed')} disabled={saving}>Bỏ qua</Button>
        </div>
      </footer>
    </section>
  );
};
