import React, { useState } from 'react';
import { aiService, type PronunciationResult } from '../../services/ai';
import { RecordPanel } from './RecordPanel';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, Disclaimer, ErrorNote, ScoreRing, WordChips } from './parts';

const SAMPLES = [
  'Please check the invoice and the schedule for the quarterly meeting.',
  'Our office will be closed on Monday because of the national holiday.',
  'I would like to reserve a conference room for next Thursday.',
  'The shipment arrived late, so we need to reschedule the delivery.',
  'Thank you for the information, I will contact you this afternoon.',
];

export const PronunciationTab: React.FC = () => {
  const [text, setText] = useState(SAMPLES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PronunciationResult | null>(null);

  const score = async (pcm: ArrayBuffer) => {
    setBusy(true);
    setError('');
    try {
      setResult(await aiService.scorePronunciation(text.trim(), pcm));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Không chấm được, hãy thử lại.');
    } finally {
      setBusy(false);
    }
  };

  const ready = /[A-Za-z]{2}/.test(text) && text.length <= 300;

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div>
          <Label htmlFor="pron-text" className="text-sm font-extrabold">Câu cần đọc (tiếng Anh)</Label>
          <Textarea
            id="pron-text" value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} maxLength={300} rows={2}
            className="mt-2 bg-surface-elevated text-base leading-relaxed"
          />
          <div className="mt-1 text-right text-[11px] text-content-muted">{text.length}/300</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLES.map((sample) => (
              <button key={sample} type="button" onClick={() => { setText(sample); setResult(null); }}
                className="rounded-full border border-line px-3 py-1 text-xs font-semibold transition hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {sample.split(' ').slice(0, 4).join(' ')}…
              </button>
            ))}
          </div>
        </div>
        <RecordPanel maxSeconds={25} busy={busy || !ready} onFinish={score} idleLabel="Ghi âm và chấm phát âm" />
        <ErrorNote message={error} />
      </Card>

      {result && (
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
            <ScoreRing score={result.score} label="Độ giống phát âm chuẩn" />
            <p className="min-w-[14rem] flex-1 text-sm leading-relaxed text-content-muted">
              AI so sánh âm bạn phát ra với âm chuẩn của từng từ. Từ màu đỏ/vàng là chỗ cần luyện lại; đọc chậm và rõ từng âm sẽ giúp điểm tăng nhanh.
            </p>
          </div>
          <WordChips words={result.words} />
          <Disclaimer />
        </Card>
      )}
    </div>
  );
};
