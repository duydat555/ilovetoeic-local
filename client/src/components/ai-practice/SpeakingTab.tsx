import React, { useState } from 'react';
import { aiService, type PracticePrompt, type SpeakingResult } from '../../services/ai';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RecordPanel } from './RecordPanel';
import { Card, Corrections, Disclaimer, ErrorNote, RubricBars, ScoreRing, SectionLabel, WordChips } from './parts';

export const KIND_LABEL: Record<PracticePrompt['kind'], string> = {
  read_aloud: 'Đọc to', respond: 'Trả lời câu hỏi', opinion: 'Nêu ý kiến', email: 'Viết email', essay: 'Viết luận',
};

export const SpeakingTab: React.FC<{ prompts: PracticePrompt[] }> = ({ prompts }) => {
  const list = prompts.filter((p) => p.skill === 'speaking');
  const [promptId, setPromptId] = useState(list[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SpeakingResult | null>(null);
  const prompt = list.find((p) => p.id === promptId);

  const submit = async (pcm: ArrayBuffer) => {
    if (!prompt) return;
    setBusy(true);
    setError('');
    try {
      setResult(await aiService.submitSpeaking(prompt.id, pcm));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Không chấm được, hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  if (!prompt) return <Card>Chưa có đề Speaking.</Card>;

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div>
          <Label htmlFor="sp-prompt" className="text-sm font-extrabold">Chọn đề</Label>
          <Select value={promptId} onValueChange={(v) => { setPromptId(v); setResult(null); setError(''); }}>
            <SelectTrigger id="sp-prompt" className="mt-2 h-11 bg-surface-elevated"><SelectValue /></SelectTrigger>
            <SelectContent>
              {list.map((p) => <SelectItem key={p.id} value={p.id}>{KIND_LABEL[p.kind]} · {p.title}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Badge variant="secondary">{KIND_LABEL[prompt.kind]}</Badge>
          <blockquote className="rounded-2xl border border-line border-l-4 border-l-brand-500 bg-surface-elevated/60 p-4 text-base leading-relaxed">{prompt.text}</blockquote>
        </div>
        <p className="text-xs leading-relaxed text-content-muted">
          {prompt.kind === 'read_aloud'
            ? 'Đọc to đoạn trên. AI chấm phát âm từng từ và mức đọc đủ.'
            : `Trả lời bằng tiếng Anh, tối đa ${prompt.seconds}s. AI nghe, chuyển thành văn bản rồi chấm nội dung, ngữ pháp, từ vựng và độ trôi chảy.`}
        </p>
        <RecordPanel key={prompt.id} maxSeconds={prompt.seconds ?? 45} busy={busy} onFinish={submit} />
        <ErrorNote message={error} />
      </Card>

      {result && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
            <ScoreRing score={result.overall} label="Điểm ước lượng" />
            <dl className="grid min-w-[14rem] flex-1 grid-cols-2 gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface-elevated/50 p-4 text-sm">
              <dt className="text-content-muted">Thời gian nói</dt><dd className="text-right font-bold tabular-nums">{result.seconds}s</dd>
              <dt className="text-content-muted">Tốc độ</dt><dd className="text-right font-bold tabular-nums">{result.words_per_minute} từ/phút</dd>
              {result.completeness !== undefined && (<><dt className="text-content-muted">Đọc đủ</dt><dd className="text-right font-bold tabular-nums">{result.completeness}%</dd></>)}
            </dl>
          </div>
          <div>
            <SectionLabel>AI nghe được</SectionLabel>
            <p className="rounded-2xl bg-surface-elevated p-3.5 text-sm italic leading-relaxed">{result.transcript || '(không nghe rõ)'}</p>
          </div>
          {result.pronunciation && <WordChips words={result.pronunciation.words} />}
          {result.rubric && (
            <div className="space-y-4">
              <RubricBars rubric={result.rubric} />
              <p className="rounded-2xl border border-line p-4 text-sm leading-relaxed">{result.rubric.summary}</p>
              <Corrections items={result.rubric.corrections} />
              {result.rubric.tip && <p className="rounded-2xl bg-brand-50 p-3.5 text-sm font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">Mẹo: {result.rubric.tip}</p>}
            </div>
          )}
          <Disclaimer />
        </Card>
      )}
    </div>
  );
};
