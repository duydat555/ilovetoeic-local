import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, BookOpen, Check, ChevronDown, Copy, RefreshCw, Bot } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PlanCard } from './PlanCard';
import { PlanningProgress } from './PlanningProgress';
import type { ChatMessage } from './types';

interface Props {
  message: ChatMessage;
  isLast: boolean;
  busy: boolean;
  onRegenerate: () => void;
  onPlanState: (id: string, s: 'open' | 'saved' | 'dismissed') => void;
}

const CopyButton: React.FC<{ text: string }> = ({ text }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard unavailable */ }
  };
  return (
    <button type="button" onClick={() => void copy()} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      <span aria-live="polite">{copied ? 'Đã chép' : 'Sao chép'}</span>
    </button>
  );
};

export const MessageView: React.FC<Props> = ({ message, isLast, busy, onRegenerate, onPlanState }) => {
  const reduce = useReducedMotion();
  const motionProps = reduce
    ? {}
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.18, ease: 'easeOut' as const } };

  if (message.role === 'user') {
    return (
      <motion.div {...motionProps} className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-br-lg bg-brand-600 px-4 py-2.5 text-[15px] leading-relaxed text-white sm:max-w-[75%]">{message.content}</p>
      </motion.div>
    );
  }

  const hasText = message.content.length > 0;
  const sources = message.sources ?? [];
  const showActions = !message.streaming && hasText;

  return (
    <motion.div {...motionProps} className="flex items-start gap-3">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface text-brand-700 dark:text-brand-300" aria-hidden="true"><Bot className="size-4" /></span>
      <div className="min-w-0 flex-1">
        {hasText ? (
          <div className={cn('tutor-md assistant-md text-[15px] leading-relaxed text-content', message.streaming && 'assistant-streaming')}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
          </div>
        ) : message.streaming && !message.planningSince ? (
          <p className="flex items-center gap-2 pt-1 text-sm font-semibold text-content-muted"><span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span>Đang soạn câu trả lời…</p>
        ) : null}

        {message.planningSince ? <PlanningProgress startedAt={message.planningSince} /> : null}
        {message.plan && <PlanCard plan={message.plan} state={message.planState ?? 'open'} onStateChange={(s) => onPlanState(message.id, s)} />}

        {message.error && (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{message.error}
          </p>
        )}

        {sources.length > 0 && !message.streaming && (
          <details className="group mt-3 rounded-2xl border border-line bg-surface">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold text-content-muted transition hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <BookOpen className="size-4" aria-hidden="true" />
              <span>Nguồn tham khảo ({sources.length})</span>
              <ChevronDown className="ml-auto size-4 transition group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="space-y-2 border-t border-line px-3.5 py-3">
              <p className="text-[11px] font-semibold text-content-muted">Câu hỏi trong kho ngữ pháp được dùng để trả lời</p>
              <ul className="space-y-2">
                {sources.map((s) => (
                  <li key={String(s.id)} className="rounded-xl bg-surface-elevated/70 px-3 py-2 text-xs leading-relaxed text-content">{s.text}</li>
                ))}
              </ul>
            </div>
          </details>
        )}

        {showActions && (
          <div className="mt-2 flex items-center gap-1 -ml-2.5">
            <CopyButton text={message.content} />
            {isLast && (
              <button type="button" onClick={onRegenerate} disabled={busy} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-content-muted transition hover:bg-surface-elevated hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
                <RefreshCw className="size-3.5" aria-hidden="true" />Tạo lại
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};
