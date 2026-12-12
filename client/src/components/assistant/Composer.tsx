import React, { useEffect, useRef } from 'react';
import { ArrowUp, AudioLines, Check, Mic, Square, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDictation } from './useDictation';
import { MAX_DICTATION_SECONDS, appendTranscript, formatClock } from './voiceHelpers';

export const MAX_MESSAGE = 2000;
const MAX_HEIGHT = 144;

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  autoFocusKey?: string | null;
  /** Opens the full-screen voice mode. Left out = no button. */
  onVoiceMode?: () => void;
  voiceDisabled?: boolean;
}

const iconBtn = 'grid size-10 shrink-0 place-items-center rounded-full text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40';

export const Composer: React.FC<Props> = ({ value, onChange, onSend, onStop, streaming, autoFocusKey, onVoiceMode, voiceDisabled }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const focusAfter = useRef(false);

  const dictation = useDictation((text) => {
    focusAfter.current = true;
    onChange(appendTranscript(valueRef.current, text, MAX_MESSAGE));
  });
  const recording = dictation.phase === 'recording' || dictation.phase === 'starting';
  const transcribing = dictation.phase === 'transcribing';
  const dictating = recording || transcribing;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value, dictating]);

  useEffect(() => { if (!streaming && !dictating) ref.current?.focus({ preventScroll: true }); }, [streaming, autoFocusKey, dictating]);

  // After the recognised text lands, put the caret at its end so the learner can fix it or just press Enter.
  useEffect(() => {
    if (dictation.phase !== 'idle' || !focusAfter.current) return;
    focusAfter.current = false;
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [dictation.phase, value]);

  const canSend = value.trim().length > 0 && !streaming && !dictating;
  const nearLimit = value.length >= MAX_MESSAGE - 300;
  const hasText = value.trim().length > 0;

  return (
    <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <div className="rounded-3xl border border-line bg-surface py-2 pl-4 pr-2 shadow-xs transition focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-ring/30" data-dictation={dictation.phase}>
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
            className={cn('block max-h-36 min-h-[2.5rem] w-full resize-none bg-transparent py-2 pr-2 text-[15px] leading-6 text-content placeholder:text-content-muted focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-60', dictating && 'hidden')}
          />

          {dictating && (
            <div className="pr-2 pt-2 text-[15px] leading-6" aria-live="polite">
              {value.trim()
                ? <p className="line-clamp-3 whitespace-pre-wrap break-words text-content">{value}</p>
                : <p className="text-content-muted">{transcribing ? 'Đang nhận chữ…' : 'Bạn cứ nói, mình đang nghe…'}</p>}
              {transcribing && value.trim() && <p className="mt-0.5 text-content-muted">Đang nhận chữ…</p>}
            </div>
          )}

          {dictating ? (
            <div className="mt-1 flex items-center gap-2.5 pt-1">
              <button type="button" onClick={dictation.cancel} aria-label="Hủy ghi âm" className={cn(iconBtn, 'bg-surface-elevated')}>
                <X className="size-5" aria-hidden="true" />
              </button>
              {transcribing ? (
                <p role="status" className="flex flex-1 items-center gap-2 text-sm font-semibold text-content-muted">
                  <span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span>Đang nhận chữ…
                </p>
              ) : (
                <>
                  <span className="dictation-rec-dot size-2 shrink-0 rounded-full bg-negative" aria-hidden="true" />
                  <div className="flex h-10 min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden" aria-hidden="true" data-testid="dictation-wave">
                    {dictation.bars.map((h, i) => (
                      <i key={i} className="block w-[3px] shrink-0 rounded-sm bg-content-muted" style={{ height: `${Math.round(4 + h * 30)}px` }} />
                    ))}
                  </div>
                  <span className="min-w-[2.6rem] text-right text-[13px] font-semibold tabular-nums text-content-muted" role="timer" aria-label={`Đã ghi ${dictation.seconds} giây, tối đa ${MAX_DICTATION_SECONDS} giây`}>
                    {formatClock(dictation.seconds)}
                  </span>
                  <button type="button" onClick={() => void dictation.confirm()} disabled={dictation.phase !== 'recording'} aria-label="Dùng đoạn ghi âm này" className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:opacity-50">
                    <Check className="size-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="mt-1 flex items-center justify-end gap-1.5">
              <button type="button" onClick={() => void dictation.start()} disabled={streaming} aria-label="Nói để nhập văn bản" title="Nói để nhập văn bản" className={iconBtn}>
                <Mic className="size-5" aria-hidden="true" />
              </button>
              {streaming ? (
                <button type="button" onClick={onStop} aria-label="Dừng" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-elevated px-4 text-sm font-bold text-content transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Square className="size-3.5 fill-current" aria-hidden="true" />Dừng
                </button>
              ) : hasText || !onVoiceMode ? (
                <button type="button" onClick={onSend} disabled={!canSend} aria-label="Gửi câu hỏi" className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-40">
                  <ArrowUp className="size-5" aria-hidden="true" />
                </button>
              ) : (
                <button type="button" onClick={onVoiceMode} disabled={voiceDisabled} aria-label="Chế độ giọng nói" className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-accent-contrast px-3 text-[13.5px] font-bold text-white transition hover:opacity-90 dark:bg-accent dark:text-accent-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-40 sm:pl-3 sm:pr-4 max-sm:w-10 max-sm:justify-center max-sm:px-0">
                  <AudioLines className="size-[18px]" aria-hidden="true" />
                  <span className="max-sm:hidden">Chế độ giọng nói</span>
                </button>
              )}
            </div>
          )}
        </div>

        {dictation.error && (
          <p role="alert" className="mt-2 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <span className="min-w-0 flex-1">{dictation.error}</span>
            <button type="button" onClick={dictation.clearError} aria-label="Đóng thông báo" className="-mr-1 grid size-6 shrink-0 place-items-center rounded-full hover:bg-rose-100 dark:hover:bg-rose-500/20"><X className="size-4" aria-hidden="true" /></button>
          </p>
        )}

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
