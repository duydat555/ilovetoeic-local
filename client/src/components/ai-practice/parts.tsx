import React from 'react';
import { AlertCircle, ArrowRight, Check, Lightbulb } from 'lucide-react';
import type { Correction, Rubric, WordScore } from '../../services/ai';
import { Card as UiCard } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const scoreTone = (score: number) =>
  score >= 85 ? 'text-emerald-600 dark:text-emerald-400' : score >= 60 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';

const chipTone = (score: number) =>
  score >= 85
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200'
    : score >= 60
      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200'
      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/30 dark:text-rose-200';

const scoreWord = (score: number) => (score >= 85 ? 'Tốt' : score >= 60 ? 'Khá' : 'Cần luyện');

/** Small uppercase section label used inside result cards. */
export const SectionLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <h4 className={cn('mb-2 text-[11px] font-extrabold uppercase tracking-wider text-content-muted', className)}>{children}</h4>
);

export const ScoreRing: React.FC<{ score: number; label: string }> = ({ score, label }) => {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="flex flex-col items-center gap-1.5" role="img" aria-label={`${label}: ${score} trên 100`}>
      <svg viewBox="0 0 100 100" className="size-32">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="8" className="stroke-slate-200 dark:stroke-slate-700/70" />
        <circle
          cx="50" cy="50" r={radius} fill="none" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(100, score) / 100)}
          transform="rotate(-90 50 50)" className={`${scoreTone(score)} stroke-current transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none`}
        />
        <text x="50" y="53" textAnchor="middle" className={`${scoreTone(score)} fill-current text-[26px] font-black`}>{score}</text>
        <text x="50" y="67" textAnchor="middle" className="fill-slate-400 text-[8px] font-bold">/100</text>
      </svg>
      <span className={cn('rounded-full border px-2.5 py-0.5 text-[11px] font-bold', chipTone(score))}>{scoreWord(score)}</span>
      <span className="max-w-[10rem] text-center text-xs font-semibold text-content-muted">{label}</span>
    </div>
  );
};

export const WordChips: React.FC<{ words: WordScore[] }> = ({ words }) => {
  const weak = words.filter((w) => w.score < 85);
  return (
    <div className="space-y-4">
      <div>
        <SectionLabel>Điểm từng từ</SectionLabel>
        <div className="flex flex-wrap gap-2" aria-label="Điểm từng từ">
          {words.map((w, i) => (
            <span key={`${w.word}-${i}`} className={cn('inline-flex items-baseline gap-1.5 rounded-xl border px-2.5 py-1 text-sm font-semibold', chipTone(w.score))} title={`${w.score}/100`}>
              {w.word} <span className="text-[11px] font-bold tabular-nums opacity-70">{w.score}</span>
            </span>
          ))}
        </div>
      </div>
      {weak.length === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <Check className="size-4 shrink-0" /> Mọi từ đều rõ, rất tốt!
        </p>
      ) : (
        <div>
          <SectionLabel>Từ cần luyện lại</SectionLabel>
          <ul className="space-y-2">
            {weak.map((w, i) => {
              const wrong = w.phonemes.filter((p) => !p.ok);
              return (
                <li key={`${w.word}-${i}`} className="rounded-2xl border border-line bg-surface-elevated/60 p-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{w.word}</span>
                    <span className={cn('text-xs font-black tabular-nums', scoreTone(w.score))}>{w.score}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-content-muted">
                    {wrong.map((p, j) => (
                      <span key={j}>
                        cần <b className="text-content">/{p.expected}/</b>{' '}
                        {p.heard ? <>nhưng nghe <b className="text-rose-600 dark:text-rose-400">/{p.heard}/</b></> : <b className="text-rose-600 dark:text-rose-400">bị thiếu</b>}
                      </span>
                    ))}
                  </div>
                  {w.tip && <p className="mt-2 flex items-start gap-1.5 text-xs text-brand-700 dark:text-brand-300"><Lightbulb className="mt-px size-3.5 shrink-0" />{w.tip}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};

const CRITERIA: Array<[keyof Rubric, string]> = [
  ['content', 'Nội dung'], ['grammar', 'Ngữ pháp'], ['vocabulary', 'Từ vựng'], ['fluency', 'Độ trôi chảy'], ['organization', 'Bố cục'],
];

export const RubricBars: React.FC<{ rubric: Rubric }> = ({ rubric }) => (
  <div className="space-y-3">
    {CRITERIA.filter(([key]) => typeof rubric[key] === 'number').map(([key, label]) => {
      const value = rubric[key] as number;
      return (
        <div key={key} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 text-[13px] font-semibold sm:w-28">{label}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700/70" role="meter" aria-valuemin={0} aria-valuemax={5} aria-valuenow={value} aria-label={label}>
            <div className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${value >= 4 ? 'bg-emerald-500' : value >= 3 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${value * 20}%` }} />
          </div>
          <span className="w-9 text-right text-xs font-black tabular-nums">{value}/5</span>
        </div>
      );
    })}
  </div>
);

export const Corrections: React.FC<{ items?: Correction[] }> = ({ items }) =>
  items && items.length > 0 ? (
    <div>
      <SectionLabel>Lỗi cần sửa</SectionLabel>
      <ul className="space-y-2">
        {items.map((c, i) => (
          <li key={i} className="rounded-2xl border border-line bg-surface-elevated/40 p-3.5 text-sm">
            <div className="text-rose-600 line-through decoration-rose-300 dark:text-rose-400 dark:decoration-rose-700">{c.original}</div>
            <div className="mt-1 flex items-start gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400"><ArrowRight className="mt-0.5 size-3.5 shrink-0" />{c.better}</div>
            {c.note && <div className="mt-1.5 text-xs leading-relaxed text-content-muted">{c.note}</div>}
          </li>
        ))}
      </ul>
    </div>
  ) : null;

export const ErrorNote: React.FC<{ message: string }> = ({ message }) =>
  message ? (
    <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />{message}
    </p>
  ) : null;

export const Disclaimer: React.FC = () => (
  <p className="border-t border-line pt-3 text-[11px] text-content-muted">Điểm do AI chạy cục bộ ước lượng để luyện tập, không phải điểm thi chính thức.</p>
);

export const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <UiCard className={cn('p-5 sm:p-6', className)}>{children}</UiCard>
);

export const primaryButton = buttonVariants({ variant: 'default' });
export const ghostButton = buttonVariants({ variant: 'outline' });
