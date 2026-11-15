import React, { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';

export const PlanningProgress: React.FC<{ startedAt: number }> = ({ startedAt }) => {
  const [seconds, setSeconds] = useState(() => Math.floor((Date.now() - startedAt) / 1000));
  useEffect(() => {
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  return (
    <div role="status" className="mt-3 rounded-2xl border border-line bg-surface-elevated/60 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"><CalendarClock className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-content">AI đang lập thời khóa biểu cho bạn…</p>
          <p className="mt-0.5 text-xs font-semibold text-content-muted">Mất khoảng 1–2 phút, bạn vui lòng giữ trang này mở. Đã chờ {seconds} giây.</p>
        </div>
      </div>
      <div className="assistant-progress mt-3 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className="assistant-progress-bar h-full w-1/3 rounded-full bg-brand-600" />
      </div>
    </div>
  );
};
