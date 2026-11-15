import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { cn } from '@/lib/utils';
import { scheduleService, type AdjustPreview } from '@/services/schedule';
import { ACTION_LABELS, describeSnapshot } from './scheduleMeta';

interface Props {
  open: boolean;
  weekStart?: string;
  onClose: () => void;
  onApplied: (weekStart: string) => void;
}

export const AdjustDialog: React.FC<Props> = ({ open, weekStart, onClose, onApplied }) => {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<AdjustPreview | null>(null);
  const [keep, setKeep] = useState<boolean[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setPreview(null);
    try {
      const result = await scheduleService.adjust(weekStart);
      setPreview(result);
      setKeep(result.changes.map(() => true));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Trợ lý AI chưa trả lời được. Bạn thử lại sau nhé.');
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => { if (open) void load(); }, [open, load]);

  const chosen = preview ? preview.changes.filter((_, i) => keep[i]) : [];

  const apply = async () => {
    if (!chosen.length) return;
    setApplying(true);
    setError('');
    try {
      await scheduleService.applyAdjust(chosen.map((c) => ({ action: c.action, sessionId: c.sessionId, after: c.after })));
      onApplied(preview?.weekStart ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không áp dụng được thay đổi.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !applying) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Bot className="size-5" />Trợ lý AI điều chỉnh lịch</DialogTitle>
          <DialogDescription>Xem gợi ý rồi chọn những thay đổi bạn muốn giữ.</DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="space-y-3" role="status" aria-live="polite">
            <p className="flex items-center gap-2 text-sm font-semibold text-content-muted">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />AI đang xem tiến độ tuần trước… Việc này có thể mất khoảng một phút.
            </p>
            <BoneyardSkeleton variant="row" count={3} />
          </div>
        )}

        {error && !loading && (
          <div className="space-y-3">
            <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{error}</p>
            {!preview && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => void load()}>Thử lại</Button>
                {/kế hoạch|chưa có/i.test(error) && (
                  <Button asChild variant="secondary"><Link to="/assistant" onClick={onClose}>Lên kế hoạch với trợ lý AI</Link></Button>
                )}
              </div>
            )}
          </div>
        )}

        {preview && !loading && (
          <div className="space-y-4">
            {preview.summary && <p className="rounded-xl bg-surface-elevated p-3 text-sm">{preview.summary}</p>}
            {preview.changes.length === 0 ? (
              <p className="text-sm text-content-muted">AI thấy lịch tuần này đã hợp lý, không cần thay đổi gì thêm.</p>
            ) : (
              <ul className="space-y-2">
                {preview.changes.map((c, i) => (
                  <li key={i}>
                    <label className={cn('flex cursor-pointer gap-3 rounded-xl border border-line p-3', keep[i] ? 'bg-surface' : 'bg-surface-elevated opacity-60')}>
                      <input
                        type="checkbox"
                        className="mt-1 size-4 shrink-0 accent-brand-600"
                        checked={!!keep[i]}
                        onChange={(e) => setKeep((k) => k.map((v, j) => (j === i ? e.target.checked : v)))}
                      />
                      <span className="min-w-0 space-y-1 text-sm">
                        <span className="block text-xs font-black uppercase tracking-wide text-brand-700 dark:text-brand-300">{ACTION_LABELS[c.action]}</span>
                        {c.before && c.after ? (
                          <span className="block break-words">
                            <span className="text-content-muted line-through">{describeSnapshot(c.before)}</span>
                            <ArrowRight className="mx-1 inline size-3.5 text-content-muted" aria-label="thành" />
                            <span className="font-semibold">{describeSnapshot(c.after)}</span>
                          </span>
                        ) : (
                          <span className={cn('block break-words font-semibold', !c.after && 'line-through')}>
                            {describeSnapshot((c.after ?? c.before)!)}
                          </span>
                        )}
                        {c.reason && <span className="block text-xs text-content-muted">{c.reason}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={applying}>Đóng</Button>
          {preview && preview.changes.length > 0 && (
            <Button onClick={() => void apply()} disabled={applying || chosen.length === 0}>
              {applying ? 'Đang áp dụng…' : `Áp dụng ${chosen.length} thay đổi`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
