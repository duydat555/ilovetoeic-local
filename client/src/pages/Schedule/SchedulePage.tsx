import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, CalendarDays, ChevronLeft, ChevronRight, Download, Plus, AlertTriangle } from 'lucide-react';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { AdjustDialog } from '@/components/schedule/AdjustDialog';
import { SessionCard } from '@/components/schedule/SessionCard';
import { SessionDetailDialog } from '@/components/schedule/SessionDetailDialog';
import { SessionFormDialog } from '@/components/schedule/SessionFormDialog';
import {
  addDays, dayMonth, groupByDate, isToday, startOfWeek, toIsoDate, parseIso, weekDays, weekLabel, weekdayName,
} from '@/components/schedule/weekLogic';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { scheduleService, type ScheduleSession, type SessionInput, type SessionStatus, type WeekData } from '@/services/schedule';

const SHORT_DAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const TodayChip: React.FC = () => (
  <span className="whitespace-nowrap rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">Hôm nay</span>
);

const SchedulePage: React.FC = () => {
  const navigate = useNavigate();
  const [weekStart, setWeekStart] = useState(() => toIsoDate(startOfWeek(new Date())));
  const [data, setData] = useState<WeekData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<ScheduleSession | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleSession | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [mobileDay, setMobileDay] = useState(() => toIsoDate(new Date()));
  const requestId = useRef(0);

  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const todayIso = toIsoDate(new Date());

  const load = useCallback(async (start: string, silent = false) => {
    const id = ++requestId.current;
    if (!silent) setLoading(true);
    setLoadError('');
    try {
      const result = await scheduleService.getWeek(start);
      if (id !== requestId.current) return;
      setData(result);
    } catch (e) {
      if (id !== requestId.current) return;
      setLoadError(e instanceof Error ? e.message : 'Không tải được thời khóa biểu.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(weekStart); }, [weekStart, load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    setMobileDay((current) => (days.includes(current) ? current : days.includes(todayIso) ? todayIso : days[0]));
  }, [days, todayIso]);

  const sessions = data?.sessions ?? [];
  const byDate = useMemo(() => groupByDate(sessions), [sessions]);
  const hasPlan = !!data?.activePlan;
  const completion = data?.completion ?? { done: 0, total: 0, rate: 0 };
  const percent = completion.total ? Math.round((completion.done / completion.total) * 100) : 0;

  const goToWeek = (iso: string) => setWeekStart(toIsoDate(startOfWeek(parseIso(iso))));
  const openCreate = () => { setEditing(null); setFormOpen(true); };

  const patchLocal = (id: number, patch: Partial<ScheduleSession>) =>
    setData((d) => d && { ...d, sessions: d.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const changeStatus = async (session: ScheduleSession, status: SessionStatus) => {
    const previous = data;
    patchLocal(session.id, { status, autoCompleted: false });
    setSelected((s) => (s && s.id === session.id ? { ...s, status, autoCompleted: false } : s));
    try {
      await scheduleService.updateSession(session.id, { status });
      void load(weekStart, true);
    } catch (e) {
      setData(previous);
      setSelected((s) => (s && s.id === session.id ? session : s));
      setNotice(e instanceof Error ? e.message : 'Không cập nhật được buổi học. Bạn thử lại nhé.');
    }
  };

  const removeSession = async (session: ScheduleSession) => {
    const previous = data;
    setData((d) => d && { ...d, sessions: d.sessions.filter((s) => s.id !== session.id) });
    try {
      await scheduleService.deleteSession(session.id);
      void load(weekStart, true);
    } catch (e) {
      setData(previous);
      setNotice(e instanceof Error ? e.message : 'Không xóa được buổi học. Bạn thử lại nhé.');
    }
  };

  const submitForm = async (input: SessionInput, editingId: number | null) => {
    if (editingId) await scheduleService.updateSession(editingId, input);
    else await scheduleService.createSession(input);
    setFormOpen(false);
    setSelected(null);
    // Jump to the week that holds the saved session.
    const target = toIsoDate(startOfWeek(parseIso(input.date)));
    if (target !== weekStart) setWeekStart(target);
    else await load(weekStart, true);
  };

  const exportIcs = async () => {
    try { await scheduleService.downloadIcs(); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Không xuất được lịch học.'); }
  };

  const startSession = (session: ScheduleSession) => {
    if (session.link) navigate(session.link);
  };

  const aiButton = (
    <Button variant="outline" onClick={() => setAdjustOpen(true)} disabled={!hasPlan}>
      <Bot />Nhờ AI điều chỉnh
    </Button>
  );

  const emptyState = (
    <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
        <CalendarDays className="size-6" />
      </div>
      <h2 className="mt-4 text-lg font-black">Tuần này chưa có buổi học nào</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-content-muted">
        Bạn có thể tự thêm buổi học, hoặc nhờ trợ lý AI lên kế hoạch phù hợp với mục tiêu điểm của bạn.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button onClick={openCreate}><Plus />Thêm buổi học</Button>
        <Button asChild variant="outline"><Link to="/assistant"><Bot />Hỏi trợ lý AI để lên kế hoạch</Link></Button>
      </div>
    </div>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div className="mx-auto w-full max-w-7xl space-y-6 pb-16 text-content">
        <header className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-2xl border border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-900/40 dark:bg-brand-500/10 dark:text-brand-300">
            <CalendarDays className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight sm:text-2xl">Thời khóa biểu</h1>
            <p className="text-sm text-content-muted">Lịch học TOEIC của bạn theo từng tuần, tự ghi nhận khi bạn học xong.</p>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Tuần trước" onClick={() => setWeekStart(toIsoDate(addDays(weekStart, -7)))}><ChevronLeft /></Button>
            <Button variant="outline" size="icon" aria-label="Tuần sau" onClick={() => setWeekStart(toIsoDate(addDays(weekStart, 7)))}><ChevronRight /></Button>
          </div>
          <Button variant="outline" onClick={() => { goToWeek(todayIso); setMobileDay(todayIso); }}>Hôm nay</Button>
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" aria-label="Chọn tuần khác" className="min-w-0 px-2 text-base font-black">
                <CalendarDays />{weekLabel(weekStart)}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" align="start">
              <Calendar
                mode="single"
                weekStartsOn={1}
                selected={parseIso(weekStart)}
                defaultMonth={parseIso(weekStart)}
                onSelect={(date) => { if (date) { goToWeek(toIsoDate(date)); setMobileDay(toIsoDate(date)); setCalendarOpen(false); } }}
              />
            </PopoverContent>
          </Popover>
          <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
            <Button onClick={openCreate}><Plus />Thêm buổi học</Button>
            <Button variant="outline" onClick={() => void exportIcs()}><Download />Xuất lịch (.ics)</Button>
            {hasPlan ? aiButton : (
              <Tooltip>
                <TooltipTrigger asChild><span tabIndex={0}>{aiButton}</span></TooltipTrigger>
                <TooltipContent>Hãy tạo kế hoạch học với trợ lý AI trước.</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {notice && (
          <p className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />{notice}
          </p>
        )}

        {loading && !data ? (
          <div className="space-y-4" aria-busy="true"><BoneyardSkeleton variant="card" height={120} /><BoneyardSkeleton variant="card" height={320} /></div>
        ) : loadError && !data ? (
          <div className="rounded-2xl border border-line bg-surface p-6 text-center">
            <p className="text-sm font-semibold text-red-700 dark:text-red-300" role="alert">{loadError}</p>
            <Button className="mt-4" variant="outline" onClick={() => void load(weekStart)}>Thử lại</Button>
          </div>
        ) : data && (
          <>
            {loadError && <p className="text-sm font-semibold text-red-700 dark:text-red-300" role="alert">{loadError}</p>}
            <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-label="Tiến độ tuần">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-content-muted">Tiến độ tuần này</p>
                  <p className="text-2xl font-black">{completion.done}<span className="text-content-muted">/{completion.total}</span> <span className="text-sm font-bold text-content-muted">buổi đã học</span></p>
                </div>
                {data.activePlan && (
                  <div className="min-w-0 max-w-xl text-sm sm:text-right">
                    <p className="font-bold">{data.activePlan.title}</p>
                    {data.activePlan.summary && <p className="line-clamp-2 text-content-muted">{data.activePlan.summary}</p>}
                  </div>
                )}
              </div>
              <div
                className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Tỉ lệ hoàn thành tuần"
              >
                <div className="h-full rounded-full bg-brand-600 transition-[width] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
              </div>
              {data.suggestAdjust && hasPlan && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">Tuần trước bạn hoàn thành dưới 60% buổi học. Nhờ AI gợi ý điều chỉnh lịch?</p>
                  <Button size="sm" onClick={() => setAdjustOpen(true)}><Bot />Gợi ý điều chỉnh</Button>
                </div>
              )}
            </section>

            {sessions.length === 0 ? emptyState : (
              <>
                {/* Desktop week grid */}
                <div className="hidden grid-cols-7 gap-3 lg:grid">
                  {days.map((iso) => {
                    const today = isToday(iso);
                    const list = byDate[iso] ?? [];
                    return (
                      <section key={iso} aria-label={`${weekdayName(iso)} ${dayMonth(iso)}`}
                        className={cn('min-w-0 rounded-2xl border p-2', today ? 'border-brand-400 bg-brand-50/60 dark:border-brand-500/50 dark:bg-brand-500/5' : 'border-line bg-surface-elevated/40')}>
                        <div className="mb-2 px-1">
                          <div className="mb-1 h-5">{today && <TodayChip />}</div>
                          <div>
                            <p className="text-xs font-bold text-content-muted">{weekdayName(iso)}</p>
                            <p className="text-base font-black">{dayMonth(iso)}</p>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {list.map((s) => <SessionCard key={s.id} session={s} compact onOpen={setSelected} />)}
                          {list.length === 0 && <p className="px-1 py-4 text-center text-xs text-content-muted">Không có buổi học</p>}
                        </div>
                      </section>
                    );
                  })}
                </div>

                {/* Mobile / tablet agenda */}
                <div className="space-y-4 lg:hidden">
                  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Chọn ngày">
                    {days.map((iso) => {
                      const d = parseIso(iso);
                      const active = mobileDay === iso;
                      const count = (byDate[iso] ?? []).length;
                      return (
                        <button key={iso} type="button" role="tab" aria-selected={active}
                          aria-label={`${weekdayName(iso)} ${dayMonth(iso)}, ${count} buổi học`}
                          onClick={() => {
                            setMobileDay(iso);
                            document.getElementById(`agenda-${iso}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
                          }}
                          className={cn('flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-surface text-content')}>
                          <span>{SHORT_DAY[d.getDay()]}</span>
                          <span className="text-lg font-black">{d.getDate()}</span>
                          <span className={cn('mt-0.5 size-1.5 rounded-full', count ? (active ? 'bg-white' : 'bg-brand-600') : 'bg-transparent')} />
                        </button>
                      );
                    })}
                  </div>
                  {days.map((iso) => {
                    const list = byDate[iso] ?? [];
                    return (
                      <section key={iso} id={`agenda-${iso}`} className="scroll-mt-20 space-y-2" aria-label={`${weekdayName(iso)} ${dayMonth(iso)}`}>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-black">{weekdayName(iso)}, {dayMonth(iso)}</h2>
                          {isToday(iso) && <TodayChip />}
                        </div>
                        {list.length ? list.map((s) => <SessionCard key={s.id} session={s} onOpen={setSelected} />)
                          : <p className="rounded-xl border border-dashed border-line px-3 py-3 text-xs text-content-muted">Không có buổi học</p>}
                      </section>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}

        <SessionDetailDialog
          session={selected}
          onClose={() => setSelected(null)}
          onStart={startSession}
          onStatus={changeStatus}
          onEdit={(s) => { setSelected(null); setEditing(s); setFormOpen(true); }}
          onDelete={removeSession}
        />
        <SessionFormDialog
          open={formOpen}
          editing={editing}
          defaultDate={days.includes(todayIso) ? todayIso : days[0]}
          weekSessions={sessions}
          onClose={() => setFormOpen(false)}
          onSubmit={submitForm}
        />
        <AdjustDialog
          open={adjustOpen}
          onClose={() => setAdjustOpen(false)}
          onApplied={(start) => {
            setAdjustOpen(false);
            if (start && start !== weekStart) setWeekStart(start); else void load(weekStart, true);
          }}
        />
      </div>
    </TooltipProvider>
  );
};

export default SchedulePage;
