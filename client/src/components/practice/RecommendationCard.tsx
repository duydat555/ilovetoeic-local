import React, { useEffect, useState } from 'react';
import { Bot, Target } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { learningService, type Recommendations } from '../../services/learning';

interface Props {
  /** The learner accepts the suggestion: the page preselects that Part and Level. */
  onApply: (part: number, level: number) => void;
}

/** Suggests the next Part and Level from the learner's own answers (knowledge tracing on the server). */
export const RecommendationCard: React.FC<Props> = ({ onApply }) => {
  const [data, setData] = useState<Recommendations | null>(null);

  useEffect(() => {
    let alive = true;
    learningService.recommendations().then((r) => { if (alive) setData(r); }).catch(() => { /* the card is optional */ });
    return () => { alive = false; };
  }, []);

  const focus = data?.focus;
  if (!focus) return null;
  const mastery = focus.mastery !== null ? Math.round(focus.mastery * 100) : null;
  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between" aria-label="Gợi ý luyện tập">
      <div className="flex min-w-0 items-start gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-900/40 dark:bg-brand-500/10 dark:text-brand-300"><Target className="size-5" /></span>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-extrabold">Gợi ý cho bạn</h2>
            <Badge variant="default">Part {focus.part} · Level {focus.level}</Badge>
            <Bot className="size-4 text-content-muted" aria-hidden />
          </div>
          <p className="text-sm leading-relaxed text-content-muted">{focus.reason}</p>
          {mastery !== null && (
            <div className="max-w-sm space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-content-muted">
                <span>Mức vững ước tính</span><span className="font-black tabular-nums text-content">{mastery}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/70" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mastery} aria-label="Mức vững ước tính">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${mastery}%` }} />
              </div>
              <p className="text-[11px] text-content-muted">Dựa trên {focus.answered} câu bạn đã làm</p>
            </div>
          )}
        </div>
      </div>
      <Button type="button" onClick={() => onApply(focus.part, focus.level)} className="shrink-0">
        Luyện ngay <ArrowRight />
      </Button>
    </Card>
  );
};
