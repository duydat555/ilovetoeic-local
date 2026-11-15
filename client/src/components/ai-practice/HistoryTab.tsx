import React, { useEffect, useState } from 'react';
import { aiService, type PracticeAttempt, type PracticeAttemptDetail } from '../../services/ai';
import { ChevronRight } from 'lucide-react';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { Badge } from '@/components/ui/badge';
import { Card, ErrorNote, SectionLabel, scoreTone } from './parts';

const KIND: Record<PracticeAttempt['kind'], string> = { pronunciation: 'Phát âm', speaking: 'Speaking', writing: 'Writing' };

export const HistoryTab: React.FC = () => {
  const [items, setItems] = useState<PracticeAttempt[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<PracticeAttemptDetail | null>(null);

  useEffect(() => {
    let alive = true;
    aiService.practiceAttempts().then((r) => { if (alive) setItems(r); }).catch(() => { if (alive) setError('Không tải được lịch sử.'); });
    return () => { alive = false; };
  }, []);

  const show = async (id: string) => {
    try { setOpen(await aiService.practiceAttempt(id)); } catch { setError('Không mở được bài làm này.'); }
  };

  if (error) return <ErrorNote message={error} />;
  if (!items) return <BoneyardSkeleton variant="row" count={4} />;
  if (items.length === 0) return <Card className="py-10 text-center"><p className="text-sm text-content-muted">Chưa có bài nào. Hãy thử luyện phát âm, Speaking hoặc Writing.</p></Card>;

  return (
    <div className="space-y-4">
      <Card className="!p-2 sm:!p-3">
        <ul className="divide-y divide-line">
          {items.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => void show(a.id)} className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-3.5 text-left transition hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${open?.id === a.id ? 'bg-surface-elevated' : ''}`}>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{KIND[a.kind]}</Badge>
                    {a.task && a.task !== 'free' && <span className="text-sm font-bold">{a.task.replace('_', ' ')}</span>}
                  </span>
                  <span className="mt-1 block text-xs text-content-muted">{new Date(a.createdAt).toLocaleString('vi-VN')}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`text-xl font-black tabular-nums ${scoreTone(a.overall)}`}>{a.overall}</span>
                  <ChevronRight className="size-4 text-content-muted" aria-hidden />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {open && (
        <Card className="space-y-4 text-sm">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-extrabold">{KIND[open.kind]}</h3>
            <span className={`text-lg font-black tabular-nums ${scoreTone(open.overall)}`}>{open.overall}<span className="text-xs font-bold text-content-muted">/100</span></span>
          </div>
          <div>
            <SectionLabel>Đề bài</SectionLabel>
            <p className="whitespace-pre-line rounded-2xl bg-surface-elevated p-3.5 text-content-muted">{open.promptText}</p>
          </div>
          <div>
            <SectionLabel>Bài làm của bạn</SectionLabel>
            <p className="whitespace-pre-line rounded-2xl border border-line p-3.5">{open.response}</p>
          </div>
          {open.result.rubric?.summary && <p className="leading-relaxed">{open.result.rubric.summary}</p>}
        </Card>
      )}
    </div>
  );
};
