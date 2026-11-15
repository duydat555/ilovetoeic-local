import React, { useState } from 'react';
import { Bot, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { aiService, AiExplanation } from '../../services/ai';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';

interface Props {
  questionId: string;
  selected?: string;
}

/** Asks the local AI to explain one question. Hidden unless the AI feature is switched on. */
export const AiExplainButton: React.FC<Props> = ({ questionId, selected = '' }) => {
  const { isFeatureEnabled } = useFeatureFlags();
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [result, setResult] = useState<AiExplanation | null>(null);
  const [error, setError] = useState('');

  if (!isFeatureEnabled('ai_voice')) return null;

  const ask = async () => {
    setState('loading');
    setError('');
    try {
      setResult(await aiService.explain(questionId, selected));
      setState('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI chưa trả lời được, hãy thử lại.');
      setState('error');
    }
  };

  return (
    <div className="mt-3">
      {!result && (
        <Button type="button" variant="outline" size="sm" onClick={ask} disabled={state === 'loading'}
          className="border-brand-200 text-brand-700 hover:bg-brand-50 dark:border-brand-900 dark:text-brand-200 dark:hover:bg-brand-500/10">
          {state === 'loading' ? <Loader2 className="animate-spin" /> : <Bot />}
          {state === 'loading' ? 'AI đang giải thích…' : 'Nhờ AI giải thích'}
        </Button>
      )}
      {state === 'error' && <p role="alert" className="mt-2 text-xs text-rose-600">{error}</p>}
      {result && (
        <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4 text-sm leading-relaxed text-content dark:border-brand-900 dark:bg-brand-950/20 dark:text-content-muted">
          <div className="mb-1 flex items-center gap-2 text-xs font-extrabold text-brand-700 dark:text-brand-200">
            <Bot className="size-4" /> AI giải thích
          </div>
          <p>{result.explanation}</p>
          {result.why_wrong && result.why_wrong.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {result.why_wrong.map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          {result.tip && <p className="mt-2 text-xs font-semibold text-brand-700 dark:text-brand-200">Mẹo: {result.tip}</p>}
          <p className="mt-2 text-[11px] text-content-muted">Do AI chạy cục bộ tạo ra, có thể sai. Hãy đối chiếu với đáp án của đề.</p>
        </div>
      )}
    </div>
  );
};
