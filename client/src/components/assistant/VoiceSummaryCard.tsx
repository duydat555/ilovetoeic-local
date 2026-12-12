import React, { useId, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, AudioLines, ListTree } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { VoiceSummaryCardData } from './voiceHelpers';

interface Props {
  data: VoiceSummaryCardData;
  onContinue: () => void;
  continueDisabled?: boolean;
}

/** Recap of a spoken conversation, shown at the end of the chat. Built from the summary event, never saved. */
export const VoiceSummaryCard: React.FC<Props> = ({ data, onContinue, continueDisabled }) => {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const transcriptId = useId();
  const noteworthy = data.keyPoints.length > 0 || data.words.length > 0 || !!data.tip;
  const subtitle = [data.durationLabel, data.turns > 0 ? `${data.turns} lượt hỏi đáp` : ''].filter(Boolean).join(' · ');

  return (
    <motion.div
      data-testid="voice-summary"
      initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="flex items-start gap-3"
    >
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-accent text-accent-contrast" aria-hidden="true"><AudioLines className="size-4" /></span>
      <section aria-label="Tóm tắt cuộc trò chuyện bằng giọng nói" className="min-w-0 flex-1 overflow-hidden rounded-[20px] border border-line bg-surface">
        <header className="flex items-center gap-3 px-4 py-3.5">
          <span className="grid size-[38px] shrink-0 place-items-center rounded-xl bg-accent/20 text-accent-strong" aria-hidden="true"><AudioLines className="size-5" /></span>
          <div className="min-w-0">
            <h3 className="text-[14.5px] font-bold leading-tight">Cuộc trò chuyện bằng giọng nói</h3>
            <p className="mt-0.5 text-[12.5px] font-medium tabular-nums text-content-faint">{subtitle}</p>
          </div>
        </header>

        <div className="space-y-3 px-4 pb-3.5 text-sm">
          {!data.available && (
            <p className="rounded-xl bg-surface-elevated px-3 py-2 text-[13.5px] text-content-muted">Mình chưa soạn được phần nhận xét lần này. Bạn vẫn có thể xem lại bản ghi bên dưới.</p>
          )}
          {data.available && !noteworthy && (
            <p className="text-[13.5px] text-content-muted">Bạn nói khá trơn tru, chưa có điểm nào cần sửa.</p>
          )}
          {data.keyPoints.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-content-faint">Điểm chính</h4>
              <ul className="list-disc space-y-1.5 pl-[18px] marker:text-content-faint">
                {data.keyPoints.map((p, i) => (
                  <li key={i} className="leading-relaxed">
                    {p.original && <span className="text-content-muted line-through decoration-negative/60">{p.original}</span>}
                    {p.original && p.better && <ArrowRight className="mx-1.5 inline size-3.5 align-[-2px] text-content-faint" aria-hidden="true" />}
                    {p.better && <b>{p.better}</b>}
                    {p.note && <span className="block text-[13px] text-content-muted">{p.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.words.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-content-faint">Từ cần nhớ</h4>
              <ul className="flex flex-wrap gap-1.5">
                {data.words.map((w, i) => (
                  <li key={i} title={w.meaning} className="inline-flex min-h-[26px] items-center gap-1.5 rounded-full bg-accent/20 px-3 py-0.5 text-[12.5px] font-bold text-accent-strong">
                    {w.word}{w.meaning && <span className="font-medium text-content-muted">· {w.meaning}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.tip && (
            <div>
              <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-content-faint">Mẹo cho lần sau</h4>
              <p className="leading-relaxed text-content">{data.tip}</p>
            </div>
          )}
        </div>

        <div
          id={transcriptId}
          className={cn('grid transition-[grid-template-rows] duration-[350ms] ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
          aria-hidden={!open}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="space-y-2 border-t border-line px-4 py-3 text-[13.5px] leading-relaxed text-content-muted" data-testid="voice-transcript">
              {data.transcript.length === 0 && <p>Chưa có bản ghi.</p>}
              {data.transcript.map((t, i) => (
                <p key={i}><b className="text-content">{t.role === 'user' ? 'Bạn' : 'Trợ lý'}:</b> {t.text}</p>
              ))}
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={transcriptId} className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-[13px] font-bold transition hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ListTree className="size-4" aria-hidden="true" />{open ? 'Ẩn bản ghi' : 'Xem bản ghi'}
          </button>
          <button type="button" onClick={onContinue} disabled={continueDisabled} className="inline-flex h-9 items-center gap-2 rounded-xl bg-accent px-3.5 text-[13px] font-bold text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
            <AudioLines className="size-4" aria-hidden="true" />Nói tiếp
          </button>
        </footer>
      </section>
    </motion.div>
  );
};
