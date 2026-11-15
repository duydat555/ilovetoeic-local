import React, { useState } from 'react';
import { Bot, Loader2 } from 'lucide-react';
import { aiService, AiReview } from '../../services/ai';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';

const List: React.FC<{ title: string; items?: string[] }> = ({ title, items }) =>
  items && items.length > 0 ? (
    <div>
      <div className="text-xs font-extrabold text-slate-500 dark:text-content-muted">{title}</div>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-content">
        {items.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  ) : null;

/** Dashboard card: the local AI reads the last 30 days of practice and writes a short review. */
export const AiReviewCard: React.FC = () => {
  const { isFeatureEnabled } = useFeatureFlags();
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [review, setReview] = useState<AiReview | null>(null);
  const [error, setError] = useState('');

  if (!isFeatureEnabled('ai_voice')) return null;

  const run = async () => {
    setState('loading');
    setError('');
    try {
      setReview(await aiService.review());
      setState('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI chưa nhận xét được, hãy thử lại.');
      setState('error');
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-border dark:bg-surface">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-content">
          <Bot className="size-5 text-brand-600" /> AI nhận xét tiến độ
        </h2>
        <button
          type="button"
          onClick={run}
          disabled={state === 'loading'}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-brand-700 disabled:opacity-60"
        >
          {state === 'loading' && <Loader2 className="size-4 animate-spin" />}
          {state === 'loading' ? 'AI đang phân tích…' : review ? 'Phân tích lại' : 'Nhờ AI nhận xét'}
        </button>
      </div>
      {!review && state !== 'error' && (
        <p className="mt-3 text-sm text-slate-500 dark:text-content-muted">AI đọc kết quả luyện tập 30 ngày gần nhất và gợi ý kế hoạch tuần tới.</p>
      )}
      {state === 'error' && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
      {review && (
        <div className="mt-4 space-y-3">
          <p className="text-sm leading-relaxed text-slate-700 dark:text-content">{review.summary}</p>
          <List title="Điểm mạnh" items={review.strengths} />
          <List title="Cần cải thiện" items={review.weaknesses} />
          <List title="Kế hoạch tuần tới" items={review.plan} />
        </div>
      )}
    </section>
  );
};
