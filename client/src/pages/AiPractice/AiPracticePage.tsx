import React, { useEffect, useState } from 'react';
import { AudioLines } from 'lucide-react';
import { aiService, type PracticePrompt } from '../../services/ai';
import { PronunciationTab } from '../../components/ai-practice/PronunciationTab';
import { SpeakingTab } from '../../components/ai-practice/SpeakingTab';
import { WritingTab } from '../../components/ai-practice/WritingTab';
import { HistoryTab } from '../../components/ai-practice/HistoryTab';
import { ErrorNote } from '../../components/ai-practice/parts';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TABS = [
  { id: 'pronunciation', label: 'Phát âm' },
  { id: 'speaking', label: 'Speaking' },
  { id: 'writing', label: 'Writing' },
  { id: 'history', label: 'Lịch sử' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export const AiPracticePage: React.FC = () => {
  const [tab, setTab] = useState<TabId>('pronunciation');
  const [prompts, setPrompts] = useState<PracticePrompt[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    aiService.practicePrompts().then((r) => { if (alive) setPrompts(r); })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : 'Không tải được đề luyện tập.'); });
    return () => { alive = false; };
  }, []);

  const loadingPrompts = <BoneyardSkeleton variant="card" height={220} />;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 pb-16 text-content">
      <header className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-900/40 dark:bg-brand-500/10 dark:text-brand-300">
          <AudioLines className="size-6" />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-black tracking-tight sm:text-2xl">Luyện nói và viết với AI</h1>
          <p className="mt-1 text-sm text-content-muted">Chấm phát âm, thi thử Speaking và Writing, chạy hoàn toàn bằng AI trên máy chủ riêng.</p>
        </div>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabId)}>
        <TabsList aria-label="Loại luyện tập" className="grid h-auto w-full grid-cols-4 gap-1 rounded-2xl border border-line bg-surface-elevated/70 p-1">
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="rounded-xl px-2 py-2.5 sm:px-3 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{t.label}</TabsTrigger>
          ))}
        </TabsList>

        <div className="mt-5 space-y-5">
          <ErrorNote message={error} />
          <TabsContent value="pronunciation" className="mt-0"><PronunciationTab /></TabsContent>
          <TabsContent value="speaking" className="mt-0">
            {prompts.length ? <SpeakingTab prompts={prompts} /> : !error && loadingPrompts}
          </TabsContent>
          <TabsContent value="writing" className="mt-0">
            {prompts.length ? <WritingTab prompts={prompts} /> : !error && loadingPrompts}
          </TabsContent>
          <TabsContent value="history" className="mt-0"><HistoryTab /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
};

export default AiPracticePage;
