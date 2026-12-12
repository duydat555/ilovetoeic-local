import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { getModalMotion } from '@/components/common/modalMotion';
import {
  MOBILE_BREAKPOINT, cardPosition, computeRect, isDone, markDone, nextVisibleIndex, pickPlacement,
  type Box, type Size,
} from './coachLogic';

export interface CoachStep { target: string; title: string; body: string; placement?: 'top' | 'bottom' | 'left' | 'right' | 'auto' }
export interface CoachMarksProps {
  storageKey: string;
  steps: CoachStep[];
  delayMs?: number;
  onFinish?: () => void;
  forceOpen?: boolean;
  onClose?: () => void;
}

const PAD = 8;

function findTarget(selector: string): HTMLElement | null {
  let list: NodeListOf<HTMLElement>;
  try { list = document.querySelectorAll<HTMLElement>(selector); } catch { return null; }
  for (const el of Array.from(list)) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    return el;
  }
  return null;
}

const getStorage = () => { try { return window.localStorage; } catch { return null; } };

export default function CoachMarks({ storageKey, steps, delayMs = 700, onFinish, forceOpen = false, onClose }: CoachMarksProps) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [vis, setVis] = useState<boolean[]>([]);
  const [box, setBox] = useState<Box | null>(null);
  const [viewport, setViewport] = useState({ width: 1024, height: 768 });
  const [cardSize, setCardSize] = useState<Size>({ width: 340, height: 190 });
  const [glide, setGlide] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const cb = useRef({ onFinish, onClose });
  cb.current = { onFinish, onClose };
  const indexRef = useRef(0);

  const computeVis = useCallback(() => stepsRef.current.map((s) => !!findTarget(s.target)), []);

  // Start: once per key (or whenever forced), only when at least one target exists.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (!forceOpen && isDone(getStorage(), storageKey)) return undefined;
    const t = window.setTimeout(() => {
      const v = computeVis();
      const first = v.indexOf(true);
      if (first < 0) return;
      prevFocus.current = document.activeElement as HTMLElement | null;
      setVis(v); indexRef.current = first; setIndex(first); setOpen(true);
    }, forceOpen ? 0 : Math.max(0, delayMs));
    return () => window.clearTimeout(t);
  }, [storageKey, forceOpen, delayMs, computeVis]);

  const close = useCallback(() => {
    markDone(getStorage(), storageKey);
    setOpen(false);
    cb.current.onFinish?.();
    cb.current.onClose?.();
  }, [storageKey]);

  const go = useCallback((dir: 1 | -1) => {
    const v = computeVis();
    const next = nextVisibleIndex(v, indexRef.current, dir);
    if (next < 0) { if (dir === 1) close(); return; }
    setVis(v); indexRef.current = next; setIndex(next); setGlide(true);
  }, [computeVis, close]);

  // Measure + follow the target.
  useEffect(() => {
    if (!open) return undefined;
    const el = findTarget(steps[index]?.target ?? '');
    let raf = 0;
    const measure = () => {
      raf = 0;
      const vp = { width: window.innerWidth, height: window.innerHeight };
      setViewport(vp);
      const t = findTarget(stepsRef.current[indexRef.current]?.target ?? '');
      if (t) { const r = t.getBoundingClientRect(); setBox(computeRect({ left: r.left, top: r.top, width: r.width, height: r.height }, vp, PAD)); }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    if (el) {
      const mobile = window.innerWidth < MOBILE_BREAKPOINT;
      const prevMargin = el.style.scrollMarginTop;
      if (mobile) el.style.scrollMarginTop = '72px';
      el.scrollIntoView({ block: mobile ? 'start' : 'center', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
      el.style.scrollMarginTop = prevMargin;
    }
    measure();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(schedule) : null;
    if (el) ro?.observe(el);
    const glideOff = window.setTimeout(() => setGlide(false), 500);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      ro?.disconnect();
      window.clearTimeout(glideOff);
    };
  }, [open, index, steps, reduce]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const { offsetWidth: width, offsetHeight: height } = cardRef.current;
    setCardSize((p) => (p.width === width && p.height === height ? p : { width, height }));
  }, [open, index, viewport.width]);

  // Focus into the card, restore on close.
  useEffect(() => {
    if (!open) return undefined;
    const t = window.setTimeout(() => cardRef.current?.focus({ preventScroll: true }), 30);
    return () => {
      window.clearTimeout(t);
      const f = prevFocus.current;
      if (f && document.contains(f)) f.focus({ preventScroll: true });
    };
  }, [open]);

  // Keyboard.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const onButton = (e.target as HTMLElement | null)?.closest?.('button');
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !onButton)) { e.preventDefault(); e.stopPropagation(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(-1); }
      else if (e.key === 'Tab' && cardRef.current) {
        const f = Array.from(cardRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, close, go]);

  if (typeof document === 'undefined') return null;

  const step = steps[index];
  const mobile = viewport.width < MOBILE_BREAKPOINT;
  const total = vis.filter(Boolean).length;
  const pos = vis.slice(0, index + 1).filter(Boolean).length;
  const isFirst = nextVisibleIndex(vis, index, -1) < 0;
  const isLast = nextVisibleIndex(vis, index, 1) < 0;
  const motionC = getModalMotion(reduce);
  const ease = reduce ? 'none' : 'cubic-bezier(.22,1,.36,1)';
  const dur = glide && !reduce ? '.45s' : '0s';

  let cardStyle: React.CSSProperties;
  if (mobile || !box) {
    cardStyle = { left: 16, right: 16, bottom: 16, width: 'auto' };
  } else {
    const side = pickPlacement(box, viewport, cardSize, step?.placement ?? 'auto');
    const p = cardPosition(box, viewport, cardSize, side);
    cardStyle = { left: p.left, top: p.top, width: Math.min(340, viewport.width - 32), transition: `left ${dur} ${ease}, top ${dur} ${ease}` };
  }

  return createPortal(
    <AnimatePresence>
      {open && step && (
        <motion.div
          key="coach"
          className="fixed inset-0 z-[100]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={motionC.backdrop.transition}
        >
          {box && (
            <div
              aria-hidden="true"
              className="fixed pointer-events-none rounded-[18px]"
              style={{
                left: box.left, top: box.top, width: box.width, height: box.height,
                boxShadow: '0 0 0 100vmax rgb(15 23 42 / .55), 0 0 0 3px rgb(var(--color-brand-primary))',
                transition: `left ${dur} ${ease}, top ${dur} ${ease}, width ${dur} ${ease}, height ${dur} ${ease}`,
              }}
            />
          )}
          <div className="fixed" style={cardStyle}>
            <motion.div
              ref={cardRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={bodyId}
              tabIndex={-1}
              className="relative rounded-[20px] border border-line bg-surface p-[18px] pb-3.5 text-content shadow-pop outline-none focus:outline-none focus-visible:!ring-0 focus-visible:!ring-offset-0"
              initial={motionC.panel.initial}
              animate={motionC.panel.animate}
              exit={motionC.panel.exit}
              transition={motionC.panel.transition}
            >
              <button
                type="button"
                onClick={close}
                aria-label="Đóng hướng dẫn"
                className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-content-muted transition-colors hover:bg-surface-hover hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <X size={18} aria-hidden="true" />
              </button>
              <p className="pr-8 text-xs font-bold uppercase tracking-wide text-accent-strong">Bước {pos} / {total}</p>
              <h3 id={titleId} className="mt-2 text-[17px] font-extrabold leading-snug tracking-tight">{step.title}</h3>
              <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-content-muted">{step.body}</p>
              <div className="mt-4 flex items-center gap-2">
                <div className="flex flex-1 gap-1.5" aria-hidden="true">
                  {vis.map((v, k) => v && (
                    <i
                      key={k}
                      className={`h-1.5 rounded-[3px] transition-all duration-300 ${k === index ? 'w-5 bg-accent' : 'w-1.5 bg-surface-hover'}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={isFirst ? close : () => go(-1)}
                  className="min-h-10 rounded-xl px-3 text-sm font-semibold text-content-muted transition-colors hover:bg-surface-hover hover:text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  {isFirst ? 'Bỏ qua' : 'Quay lại'}
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  className="min-h-10 rounded-xl bg-accent px-4 text-sm font-bold text-accent-contrast transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                >
                  {isLast ? 'Hoàn tất' : 'Tiếp theo'}
                </button>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
