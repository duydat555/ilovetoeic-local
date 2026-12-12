import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Mic, MicOff, Settings2, X } from 'lucide-react';
import type { VoiceState } from '@/hooks/voiceReducer';
import type { VoiceSettings } from '@/services/ai';
import { VoiceSettingsSheet } from '@/components/voice/VoiceSettingsSheet';
import { cn } from '@/lib/utils';
import { VOICE_STATUS_LABEL, formatClock, pickCaption, voiceStatus } from './voiceHelpers';

// The settings sheet is written for a dark screen; here it follows the app's own light/dark tokens instead.
const SHEET_THEME = {
  '--vo-ground': 'rgb(var(--color-bg-surface))',
  '--vo-surface': 'rgb(var(--color-bg-canvas))',
  '--vo-surface-2': 'rgb(var(--color-bg-elevated))',
  '--vo-line': 'rgb(var(--color-border-subtle))',
  '--vo-text': 'rgb(var(--color-text-primary))',
  '--vo-muted': 'rgb(var(--color-text-secondary))',
  '--vo-accent': 'rgb(var(--color-brand-primary))',
  '--vo-warm': 'rgb(var(--color-accent-red))',
} as React.CSSProperties;

interface Props {
  state: VoiceState;
  settings: VoiceSettings;
  getLevel: () => number;
  onSettingsChange: (next: VoiceSettings) => void;
  onToggleMute: () => void;
  onEnd: () => void;
  onRetry: () => void;
  /** Close without waiting for the review (error state, or the review is taking too long). */
  onClose: () => void;
}

const round = 'grid size-16 shrink-0 place-items-center rounded-full transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100';

export const VoiceModeOverlay: React.FC<Props> = ({ state, settings, getLevel, onSettingsChange, onToggleMute, onEnd, onRetry, onClose }) => {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const glyphRef = useRef<HTMLDivElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const startedAt = useRef(Date.now());

  const failed = state.phase === 'error';
  const status = voiceStatus(state.phase, state.agent);
  const dataState = failed ? 'muted' : status;
  const live = state.phase === 'live';
  const caption = pickCaption(state);
  const showCaption = settings.captions && caption.text;

  const stateRef = useRef({ status, failed });
  stateRef.current = { status, failed };
  const levelRef = useRef(getLevel);
  levelRef.current = getLevel;

  // Orb: one animation frame loop writes --amp straight to the DOM, so React does not re-render 60 times a second.
  useEffect(() => {
    const orb = orbRef.current;
    if (!orb) return undefined;
    let raf = 0;
    let amp = 0;
    const bars = () => Array.from(glyphRef.current?.querySelectorAll<HTMLElement>('b') ?? []);
    const paint = (now: number) => {
      const { status: s, failed: f } = stateRef.current;
      const active = !f && (s === 'listening' || s === 'speaking');
      const target = reduce ? (active ? 0.3 : 0) : active ? Math.min(1, levelRef.current() * 1.4) : 0;
      amp += (target - amp) * (reduce ? 1 : 0.22);
      orb.style.setProperty('--amp', amp.toFixed(3));
      const gain = s === 'speaking' ? 1 : 0.7;
      bars().forEach((b, i) => {
        b.style.height = `${Math.round(12 + (reduce ? amp * 20 : Math.abs(Math.sin(now / 120 + i * 1.3)) * 44 * amp * gain * 1.4))}px`;
      });
      if (!reduce) raf = requestAnimationFrame(paint);
    };
    if (reduce) {
      const id = window.setInterval(() => paint(performance.now()), 250);
      return () => window.clearInterval(id);
    }
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, [reduce]);

  useEffect(() => {
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt.current) / 1000)), 500);
    return () => window.clearInterval(id);
  }, []);

  // Focus goes in on open and comes back to the button that opened the screen on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = rootRef.current?.querySelector<HTMLElement>('[data-autofocus]');
    first?.focus();
    return () => { previous?.focus?.(); };
  }, []);

  const toggleRef = useRef(onToggleMute);
  toggleRef.current = onToggleMute;
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const liveRef = useRef({ live, failed, settingsOpen });
  liveRef.current = { live, failed, settingsOpen };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { live: isLive, failed: isFailed, settingsOpen: sheet } = liveRef.current;
      if (sheet) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (isFailed) closeRef.current(); else if (isLive) endRef.current();
        return;
      }
      const typing = event.target instanceof HTMLElement && /^(input|textarea|select)$/i.test(event.target.tagName);
      if ((event.key === 'm' || event.key === 'M') && !event.ctrlKey && !event.metaKey && !typing && isLive) {
        toggleRef.current();
        return;
      }
      if (event.key === 'Tab') {
        const items = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []);
        if (!items.length) { event.preventDefault(); return; }
        const index = items.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const label = failed ? 'Chưa kết nối được' : VOICE_STATUS_LABEL[status];
  const dotClass = failed || status === 'muted' ? 'bg-negative' : status === 'listening' ? 'bg-positive' : 'bg-accent';

  return (
    <motion.div
      ref={rootRef}
      role="dialog" aria-modal="true" aria-label="Chế độ giọng nói"
      data-s={dataState}
      className="vmode fixed inset-0 z-[65] flex flex-col items-center bg-canvas text-content dark:bg-[rgb(11_15_23)]"
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.03 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.03 }}
      transition={{ duration: reduce ? 0.12 : 0.4, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex w-full items-center justify-between px-4 pb-2 pt-[max(1.1rem,env(safe-area-inset-top))] text-[13.5px] font-semibold text-content-muted sm:px-6">
        <span className="flex items-center gap-2"><i className={cn('size-2 rounded-full', failed ? 'bg-negative' : 'bg-positive')} aria-hidden="true" />Chế độ giọng nói</span>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Cài đặt giọng nói" className="grid size-10 place-items-center rounded-full transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Settings2 className="size-5" aria-hidden="true" />
          </button>
          <span className="min-w-[2.6rem] text-right tabular-nums" aria-label="Thời gian trò chuyện">{formatClock(seconds)}</span>
        </span>
      </div>

      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
        <div ref={orbRef} className="vmode-orb" aria-hidden="true">
          <i className="h2" /><i className="h1" /><i className="core" />
          <div ref={glyphRef} className="vmode-glyph relative z-[2] flex h-[60px] items-center gap-1.5 text-accent-contrast">
            {failed || status === 'muted' ? <MicOff className="size-9" />
              : status === 'thinking' || status === 'ending' ? <span className="assistant-dots" style={{ gap: 5 }}><i style={{ width: 9, height: 9 }} /><i style={{ width: 9, height: 9 }} /><i style={{ width: 9, height: 9 }} /></span>
                : status === 'connecting' ? null
                  : [0, 1, 2, 3, 4].map((i) => <b key={i} />)}
          </div>
        </div>
      </div>

      <div className="min-h-[9.5rem] w-[min(720px,100%-2rem)] pb-3 text-center" aria-live="polite">
        <span className="mb-3.5 inline-flex h-7 items-center gap-2 rounded-full bg-surface-elevated px-3 text-[12.5px] font-bold text-content-muted" data-testid="voice-status">
          <i className={cn('size-2 rounded-full', dotClass)} aria-hidden="true" />{label}
        </span>
        {failed ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-4">
            <p role="alert" className="flex items-start gap-2 text-balance text-left text-base font-semibold leading-snug text-content">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-negative" aria-hidden="true" />
              <span>{state.error}{state.errorCode === 'mic' ? ' Hãy bật quyền micro trên thanh địa chỉ của trình duyệt rồi thử lại.' : ''}</span>
            </p>
            <div className="flex gap-2.5">
              <button type="button" data-autofocus onClick={onRetry} className="h-11 rounded-full bg-accent px-6 text-sm font-bold text-accent-contrast transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas">Thử lại</button>
              <button type="button" onClick={onClose} className="h-11 rounded-full border border-line bg-surface px-6 text-sm font-bold text-content transition hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Đóng</button>
            </div>
          </div>
        ) : (
          <>
            <p
              data-testid="voice-caption" data-kind={caption.kind}
              className={cn('mx-auto min-h-[2.9em] max-w-full text-balance text-[clamp(20px,3.2vw,28px)] font-semibold leading-[1.45] tracking-[-0.015em]',
                caption.kind === 'user' ? 'text-content-muted' : 'text-content')}
            >
              {showCaption ? caption.text : (!settings.captions || status !== 'listening' ? '' : <span className="text-content-faint">Hãy nói điều bạn muốn hỏi, mình đang nghe.</span>)}
            </p>
            {state.notice && <p className="mt-2 text-sm font-medium text-content-muted">{state.notice}</p>}
            {state.phase === 'ending' && (
              <button type="button" onClick={onClose} className="mt-3 text-sm font-bold text-content-muted underline-offset-4 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Đóng, không cần tổng kết</button>
            )}
          </>
        )}
      </div>

      <div className={cn('flex items-start gap-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-2 sm:gap-8', failed && 'hidden')}>
        <div className="flex flex-col items-center gap-2 text-xs font-semibold text-content-faint">
          <button
            type="button" onClick={onToggleMute} disabled={!live} aria-pressed={state.muted}
            aria-label={state.muted ? 'Bật micro' : 'Tắt micro'}
            className={cn(round, state.muted ? 'bg-negative/15 text-negative' : 'bg-surface-elevated text-content')}
          >
            {state.muted ? <MicOff className="size-[26px]" aria-hidden="true" /> : <Mic className="size-[26px]" aria-hidden="true" />}
          </button>
          <span>{state.muted ? 'Bật micro' : 'Tắt micro'}</span>
        </div>
        <div className="flex flex-col items-center gap-2 text-xs font-semibold text-content-faint">
          <button
            type="button" data-autofocus onClick={onEnd} disabled={state.phase === 'ending'}
            aria-label="Kết thúc cuộc trò chuyện"
            className={cn(round, 'size-[72px] bg-negative text-white')}
          >
            <X className="size-[26px]" aria-hidden="true" />
          </button>
          <span>Kết thúc</span>
        </div>
      </div>

      <div style={SHEET_THEME}>
        <VoiceSettingsSheet
          open={settingsOpen} settings={settings} inConversation={state.phase !== 'error'} hideRoleplay
          onChange={onSettingsChange} onClose={() => setSettingsOpen(false)}
        />
      </div>
    </motion.div>
  );
};
