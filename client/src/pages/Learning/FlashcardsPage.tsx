import React, { useCallback, useEffect, useState } from 'react';
import { Bot, CheckCircle2, Layers, Loader2 } from 'lucide-react';
import { learningService, type CardGrade, type Flashcard, type FlashcardSummary } from '../../services/learning';
import { Card, ErrorNote } from '../../components/ai-practice/parts';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const GRADES: Array<{ id: CardGrade; label: string; hint: string; tone: string }> = [
  { id: 'again', label: 'Quên', hint: 'Học lại sau 10 phút', tone: 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200 dark:hover:bg-rose-950/50' },
  { id: 'hard', label: 'Khó', hint: 'Ôn sớm hơn', tone: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-950/50' },
  { id: 'good', label: 'Nhớ', hint: 'Ôn theo lịch', tone: 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200 dark:hover:bg-sky-950/50' },
  { id: 'easy', label: 'Dễ', hint: 'Ôn thưa hơn', tone: 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200 dark:hover:bg-emerald-950/50' },
];


export const FlashcardsPage: React.FC = () => {
  const [summary, setSummary] = useState<FlashcardSummary | null>(null);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [done, setDone] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, due] = await Promise.all([learningService.flashcardSummary(), learningService.dueFlashcards()]);
      setSummary(s);
      setCards(due);
      setRevealed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được thẻ ôn.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setCreating(true);
    setError('');
    setNote('');
    try {
      const r = await learningService.generateFlashcards();
      setNote(r.created ? `Đã tạo ${r.created} thẻ mới từ câu bạn làm sai.${r.remaining ? ` Còn ${r.remaining} câu nữa, bấm tạo tiếp để AI làm thêm.` : ''}` : 'Chưa tạo được thẻ nào, hãy thử lại.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được thẻ.');
    } finally {
      setCreating(false);
    }
  };

  const grade = async (value: CardGrade) => {
    const card = cards[0];
    if (!card || busy) return;
    setBusy(true);
    setError('');
    try {
      await learningService.reviewFlashcard(card.id, value);
      setCards((list) => list.slice(1));
      setDone((n) => n + 1);
      setRevealed(false);
      setSummary((s) => (s ? { ...s, due: Math.max(0, s.due - 1) } : s));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được kết quả.');
    } finally {
      setBusy(false);
    }
  };

  const card = cards[0];
  const sessionTotal = done + cards.length;
  const percent = sessionTotal > 0 ? Math.round((done / sessionTotal) * 100) : 0;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 pb-16 text-content">
      <header className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-900/40 dark:bg-brand-500/10 dark:text-brand-300"><Layers className="size-6" /></span>
        <div className="min-w-0">
          <h1 className="text-xl font-black tracking-tight sm:text-2xl">Thẻ ôn câu sai</h1>
          <p className="mt-1 text-sm text-content-muted">AI biến câu Part 5 bạn làm sai thành thẻ ghi nhớ, nhắc lại đúng lúc sắp quên.</p>
        </div>
      </header>

      <ErrorNote message={error} />

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {summary ? (
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-content-muted">
              <Badge variant="secondary">Cần ôn hôm nay: <b className="ml-1 tabular-nums">{summary.due}</b></Badge>
              <Badge variant="outline">Tổng số thẻ: <b className="ml-1 tabular-nums">{summary.total}</b></Badge>
            </div>
          ) : <BoneyardSkeleton variant="text" width={220} height={24} />}
          <Button type="button" variant="outline" onClick={() => void create()} disabled={creating || !summary || summary.available === 0}>
            {creating ? <Loader2 className="animate-spin" /> : <Bot />}
            {creating ? 'AI đang tạo thẻ…' : summary && summary.available > 0 ? `Tạo thẻ từ ${summary.available} câu sai` : 'Chưa có câu sai mới'}
          </Button>
        </div>
        {sessionTotal > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-content-muted">
              <span>Tiến độ hôm nay</span>
              <span className="tabular-nums">{done}/{sessionTotal} thẻ</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/70" role="progressbar" aria-valuemin={0} aria-valuemax={sessionTotal} aria-valuenow={done} aria-label="Tiến độ ôn thẻ hôm nay">
              <div className="h-full rounded-full bg-brand-600 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}
      </Card>
      {note && <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">{note}</p>}

      {card ? (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">Thẻ {done + 1}</Badge>
            <Badge variant="outline">{card.point}</Badge>
          </div>
          {card.question && (
            <div className="space-y-3">
              <p className="text-lg font-semibold leading-relaxed sm:text-xl">{card.question.text}</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {Object.entries(card.question.options).map(([key, text]) => {
                  const correct = revealed && key === card.question?.correct;
                  return (
                    <li key={key} className={cn('flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-sm transition', correct ? 'border-emerald-400 bg-emerald-50 font-bold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-line bg-surface-elevated/40')}>
                      <span className={cn('grid size-6 shrink-0 place-items-center rounded-lg text-xs font-black', correct ? 'bg-emerald-600 text-white' : 'bg-surface text-content-muted ring-1 ring-line')}>{key}</span>
                      <span className="pt-0.5">{text}</span>
                      {correct && <CheckCircle2 className="ml-auto size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {!revealed ? (
            <Button type="button" size="lg" className="w-full" onClick={() => setRevealed(true)}>Hiện đáp án và quy tắc</Button>
          ) : (
            <>
              <div className="space-y-3 rounded-2xl border border-line bg-surface-elevated/60 p-4 text-sm leading-relaxed">
                <p><b>Quy tắc:</b> {card.rule}</p>
                <p className="border-t border-line pt-3"><b>Ví dụ:</b> {card.exampleEn}<br /><span className="text-content-muted">{card.exampleVi}</span></p>
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-content-muted">Bạn nhớ câu này tới đâu?</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {GRADES.map((g) => (
                  <button key={g.id} type="button" disabled={busy} onClick={() => void grade(g.id)}
                    className={cn('rounded-2xl border px-3 py-3 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', g.tone)}>
                    <span className="block text-sm font-extrabold">{g.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-tight opacity-80">{g.hint}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </Card>
      ) : summary ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400"><CheckCircle2 className="size-6" /></span>
          <p className="max-w-sm text-sm leading-relaxed text-content-muted">
            {done > 0 ? `Tuyệt vời, bạn đã ôn ${done} thẻ. Thẻ tiếp theo sẽ xuất hiện khi đến hạn.` : summary.total > 0 ? 'Hôm nay không còn thẻ nào cần ôn.' : 'Bạn chưa có thẻ nào. Làm bài Part 5 trong "Luyện theo Levels", câu sai sẽ được dùng để tạo thẻ.'}
          </p>
        </Card>
      ) : !error ? <BoneyardSkeleton variant="card" height={260} /> : null}
    </div>
  );
};

export default FlashcardsPage;
