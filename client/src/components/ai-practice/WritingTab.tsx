import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { aiService, type PracticePrompt, type WritingResult } from '../../services/ai';
import { KIND_LABEL } from './SpeakingTab';
import { Card, Corrections, Disclaimer, ErrorNote, RubricBars, ScoreRing, SectionLabel } from './parts';

export const WritingTab: React.FC<{ prompts: PracticePrompt[] }> = ({ prompts }) => {
  const list = prompts.filter((p) => p.skill === 'writing');
  const [promptId, setPromptId] = useState(list[0]?.id ?? '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<WritingResult | null>(null);
  const prompt = list.find((p) => p.id === promptId);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  const submit = async () => {
    if (!prompt) return;
    setBusy(true);
    setError('');
    try {
      setResult(await aiService.submitWriting(prompt.id, text));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Không chấm được, hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  if (!prompt) return <Card>Chưa có đề Writing.</Card>;

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div>
          <Label htmlFor="wr-prompt" className="text-sm font-extrabold">Chọn đề</Label>
          <Select value={promptId} onValueChange={(v) => { setPromptId(v); setResult(null); setError(''); setText(''); }}>
            <SelectTrigger id="wr-prompt" className="mt-2 h-11 bg-surface-elevated"><SelectValue /></SelectTrigger>
            <SelectContent>
              {list.map((p) => <SelectItem key={p.id} value={p.id}>{KIND_LABEL[p.kind]} · {p.title}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Badge variant="secondary">{KIND_LABEL[prompt.kind]}</Badge>
          <blockquote className="whitespace-pre-line rounded-2xl border border-line border-l-4 border-l-brand-500 bg-surface-elevated/60 p-4 text-base leading-relaxed">{prompt.text}</blockquote>
        </div>
        <div>
          <Label htmlFor="wr-text" className="text-sm font-extrabold">Bài làm của bạn (tiếng Anh) · gợi ý {prompt.minutes} phút</Label>
          <Textarea id="wr-text" value={text} onChange={(e) => setText(e.target.value)} rows={9} maxLength={3500}
            className="mt-2 bg-surface-elevated text-base leading-relaxed" />
          <div className="mt-1.5 text-xs font-semibold tabular-nums text-content-muted">{words} từ</div>
        </div>
        <Button type="button" onClick={submit} disabled={busy || words < 5} className="w-full sm:w-auto">
          {busy && <Loader2 className="animate-spin" />}
          {busy ? 'AI đang chấm…' : 'Nộp bài và nhận xét'}
        </Button>
        <ErrorNote message={error} />
      </Card>

      {result && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
            <ScoreRing score={result.overall} label="Điểm ước lượng" />
            <div className="min-w-[14rem] flex-1"><RubricBars rubric={result.rubric} /></div>
          </div>
          <p className="rounded-2xl border border-line p-4 text-sm leading-relaxed">{result.rubric.summary}</p>
          <Corrections items={result.rubric.corrections} />
          {result.rubric.improved && (
            <div>
              <SectionLabel>Gợi ý bản viết tốt hơn</SectionLabel>
              <p className="whitespace-pre-line rounded-2xl bg-surface-elevated p-4 text-sm leading-relaxed">{result.rubric.improved}</p>
            </div>
          )}
          <Disclaimer />
        </Card>
      )}
    </div>
  );
};
