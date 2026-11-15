import React, { useEffect, useRef } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { cn } from '@/lib/utils';

export const MAX_MESSAGE = 2000;
const MAX_HEIGHT = 144;

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  autoFocusKey?: string | null;
}

export const Composer: React.FC<Props> = ({ value, onChange, onSend, onStop, streaming, autoFocusKey }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  useEffect(() => { if (!streaming) ref.current?.focus({ preventScroll: true }); }, [streaming, autoFocusKey]);

  const canSend = value.trim().length > 0 && !streaming;
  const nearLimit = value.length >= MAX_MESSAGE - 300;

  return (
    <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <div className="flex items-end gap-2 rounded-3xl border border-line bg-surface py-2 pl-4 pr-2 shadow-xs transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-ring/30">
          <textarea
            ref={ref}
            value={value}
            rows={1}
            maxLength={MAX_MESSAGE}
            disabled={streaming}
            aria-label="Nhập câu hỏi"
            placeholder="Hỏi về ngữ pháp, từ vựng, kế hoạch học…"
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
            className="max-h-36 min-h-[2.5rem] flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 text-content placeholder:text-content-muted focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-60"
          />
          {streaming ? (
            <button type="button" onClick={onStop} aria-label="Dừng" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-elevated px-4 text-sm font-bold text-content transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Square className="size-3.5 fill-current" aria-hidden="true" />Dừng
            </button>
          ) : (
            <button type="button" onClick={onSend} disabled={!canSend} aria-label="Gửi câu hỏi" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-40">
              <ArrowUp className="size-5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between px-2 text-[11px] font-semibold text-content-muted">
          <span className="hidden sm:inline">Enter để gửi, Shift + Enter để xuống dòng</span>
          <span className={cn('ml-auto tabular-nums', nearLimit && 'text-amber-600 dark:text-amber-400')} aria-live="polite">
            {nearLimit ? `${value.length}/${MAX_MESSAGE}` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};
