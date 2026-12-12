import React from 'react';
import {
  ArrowRight, Check, CheckCircle2, Eye, Headphones, Info, Keyboard, Languages, ListChecks, Mic, Pencil, X,
} from 'lucide-react';
import { Kbd } from '../shadowing/parts';
import { MODES, type IconName, type LessonMode } from '../shadowing/lessonModes';

const ICONS: Record<IconName, React.ComponentType<{ className?: string }>> = {
  mic: Mic, pencil: Pencil, eye: Eye, languages: Languages, 'list-checks': ListChecks,
  'check-circle': CheckCircle2, keyboard: Keyboard, headphones: Headphones,
};

export const ModeIcon: React.FC<{ mode: LessonMode; className?: string }> = ({ mode, className = 'size-4' }) => {
  const Icon = ICONS[MODES[mode].icon];
  return <Icon className={className} />;
};

/** Imperative handle the lesson shell uses to route number keys and H to an exercise. */
export interface QuizHandle {
  choose: (n: number) => void;
  hint: () => void;
}

/** Card header: "CÂU 6/14", the mode tag and an optional right-hand slot; then the one-line instruction. */
export const ModeHead: React.FC<{ mode: LessonMode; label?: string; info: string; right?: React.ReactNode }> = ({ mode, label, info, right }) => (
  <>
    <div className="sh-scard-h">
      <span className="sh-eyebrow sh-num">{label}</span>
      <span className="lu-modetag"><ModeIcon mode={mode} className="size-3.5" />{MODES[mode].name}</span>
      <span className="sh-sp" />
      {right}
    </div>
    <p className="lu-instr"><Info className="size-4 shrink-0" />{info}</p>
  </>
);

/** Collapsing result block (opens with the same grid-rows trick as the Shadowing result). */
export const Reveal: React.FC<{ open: boolean; children: React.ReactNode; testId?: string }> = ({ open, children, testId }) => {
  // The block keeps its last content while it folds away.
  const last = React.useRef<React.ReactNode>(null);
  if (open) last.current = children;
  return (
    <div className={`sh-result-wrap ${open ? 'sh-open' : ''}`} aria-hidden={!open} data-testid={testId} {...(open ? {} : ({ inert: '' } as Record<string, string>))}>
      <div>{open ? children : last.current}</div>
    </div>
  );
};

export const Feedback: React.FC<{ ok: boolean; title: string; children?: React.ReactNode }> = ({ ok, title, children }) => (
  <div className={`lu-fb ${ok ? 'lu-ok' : 'lu-bad'}`} role="status" aria-live="polite" data-testid="quiz-feedback" data-ok={ok ? '1' : '0'}>
    <span className="lu-fi">{ok ? <Check className="size-5" /> : <X className="size-5" />}</span>
    <div><b>{title}</b>{children && <p>{children}</p>}</div>
  </div>
);

export const NextButton: React.FC<{ onNext?: () => void; show: boolean }> = ({ onNext, show }) => (
  show && onNext ? (
    <button type="button" className="sh-btn sh-primary" onClick={onNext} data-testid="next-btn">
      Câu tiếp <ArrowRight className="size-4" /><Kbd className="sh-d-only lu-kbd-on">Enter</Kbd>
    </button>
  ) : null
);
