import React, { useState } from 'react';
import { Compass, Loader2, ArrowRight, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { authFetch } from '../../services/backend';

interface PlacementQuestion {
  id: string;
  text: string;
  options: Record<string, string>;
}

type PlacementResponse =
  | { done: false; question: PlacementQuestion; index: number; total: number; last: { correct: boolean; correct_answer: string } | null }
  | { done: true; recommended_level: number; correct: number; total: number; last: { correct: boolean; correct_answer: string } | null };

interface Props {
  /** Called when the learner accepts the recommendation, so the page can preselect Part 5 at that Level. */
  onApply: (level: number) => void;
}

const requestNext = (history: Array<{ question_id: string; selected: string }>) =>
  authFetch<PlacementResponse>('/placement/next', { method: 'POST', body: JSON.stringify({ part: 5, history }) });

/** Short adaptive quiz (8 Part 5 questions) that recommends a starting Level. Nothing is saved. */
export const PlacementCard: React.FC<Props> = ({ onApply }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Array<{ question_id: string; selected: string }>>([]);
  const [current, setCurrent] = useState<PlacementResponse | null>(null);
  const [feedback, setFeedback] = useState('');

  const load = async (nextHistory: Array<{ question_id: string; selected: string }>) => {
    setBusy(true);
    setError('');
    try {
      const response = await requestNext(nextHistory);
      setHistory(nextHistory);
      setCurrent(response);
      setFeedback(response.last ? (response.last.correct ? 'Chính xác!' : `Chưa đúng, đáp án là ${response.last.correct_answer}.`) : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được câu hỏi, hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    setOpen(true);
    setCurrent(null);
    void load([]);
  };

  const answer = (choice: string) => {
    if (busy || !current || current.done) return;
    void load([...history, { question_id: current.question.id, selected: choice }]);
  };

  if (!open) {
    return (
      <Card className="flex flex-col gap-4 border-brand-200/70 bg-brand-50/50 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-brand-900/40 dark:bg-brand-500/5">
        <div className="flex items-start gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-brand-200/80 bg-surface text-brand-700 dark:border-brand-900/40 dark:bg-brand-500/10 dark:text-brand-300"><Compass className="size-5" /></span>
          <div className="space-y-1">
            <h2 className="text-base font-extrabold">Chưa biết bắt đầu từ Level nào?</h2>
            <p className="text-sm leading-relaxed text-content-muted">Làm 8 câu Part 5 (khoảng 2 phút), hệ thống tự điều chỉnh độ khó và gợi ý Level phù hợp.</p>
          </div>
        </div>
        <Button type="button" onClick={start} className="shrink-0">Xếp lớp nhanh</Button>
      </Card>
    );
  }

  return (
    <Card className="border-brand-200/70 p-5 dark:border-brand-900/40 sm:p-6" aria-live="polite">
      {error && (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => load(history)}>Thử lại</Button>
        </div>
      )}
      {!error && !current && <Loader2 className="size-5 animate-spin text-brand-600" />}
      {!error && current && !current.done && (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-content-muted">
              <span>Câu {current.index}/{current.total} · Part 5</span>
              {feedback && <Badge variant="outline" className={current.last?.correct ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300' : 'border-amber-300 text-amber-700 dark:border-amber-800 dark:text-amber-300'}>{feedback}</Badge>}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/70" role="progressbar" aria-valuemin={0} aria-valuemax={current.total} aria-valuenow={current.index} aria-label="Tiến độ xếp lớp">
              <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(current.index / current.total) * 100}%` }} />
            </div>
          </div>
          <p className="text-lg font-semibold leading-relaxed">{current.question.text}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(current.question.options).map(([key, text]) => (
              <button
                key={key}
                type="button"
                disabled={busy}
                onClick={() => answer(key)}
                className="flex items-start gap-3 rounded-2xl border border-line bg-surface-elevated/40 px-3.5 py-3 text-left text-sm transition hover:border-brand-400 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 dark:hover:bg-brand-500/10"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-surface text-xs font-black text-brand-700 ring-1 ring-line dark:text-brand-300">{key}</span>
                <span className="pt-0.5">{text}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {!error && current?.done && (
        <div className="space-y-4">
          <p className="text-xs font-bold text-content-muted">{feedback} Bạn đúng {current.correct}/{current.total} câu.</p>
          <div className="flex items-center gap-4">
            <span className={cn('grid size-14 shrink-0 place-items-center rounded-2xl bg-brand-600 text-2xl font-black text-white')} aria-hidden>{current.recommended_level}</span>
            <div>
              <h2 className="text-lg font-extrabold">Gợi ý: bắt đầu Part 5 ở Level {current.recommended_level}</h2>
              <p className="mt-1 text-sm leading-relaxed text-content-muted">Đây chỉ là gợi ý từ 8 câu, bạn vẫn có thể chọn Level khác. Kết quả này không được lưu.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => { onApply(current.recommended_level); setOpen(false); }}>
              Chọn Level {current.recommended_level} <ArrowRight />
            </Button>
            <Button type="button" variant="outline" onClick={start}>
              <RotateCcw /> Làm lại
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
};
