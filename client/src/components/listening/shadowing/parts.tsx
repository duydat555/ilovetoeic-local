import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
}

/** Segmented control with a sliding thumb (design `.seg`). */
export function Seg<T extends string | number>({
  options, value, onChange, label, className = '', id,
}: { options: SegOption<T>[]; value: T | null; onChange: (value: T) => void; label: string; className?: string; id?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      const el = wrap?.querySelector<HTMLElement>('[aria-pressed="true"]');
      setThumb(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' && wrapRef.current ? new ResizeObserver(measure) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    return () => ro?.disconnect();
  }, [value, options.length]);

  return (
    <div ref={wrapRef} id={id} className={`sh-seg ${className}`} role="group" aria-label={label}>
      {thumb && <span className="sh-thumb" style={{ width: thumb.w, transform: `translateX(${thumb.x - 3}px)` }} />}
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Score ring: stroke runs in 1 s, the number counts up in 0.9 s (instant with reduced motion). */
export const ScoreRing: React.FC<{ score: number; tone: '' | 'khá' | 'kem' }> = ({ score, tone }) => {
  const [shown, setShown] = useState(0);
  const [offset, setOffset] = useState(289);
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setShown(score); setOffset(289 * (1 - score / 100)); return undefined; }
    setShown(0);
    setOffset(289);
    const raf0 = requestAnimationFrame(() => setOffset(289 * (1 - score / 100)));
    const t0 = performance.now();
    let raf = 0;
    const up = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      setShown(Math.round(score * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(up);
    };
    raf = requestAnimationFrame(up);
    return () => { cancelAnimationFrame(raf0); cancelAnimationFrame(raf); };
  }, [score]);
  return (
    <div className={`sh-ring ${tone ? `sh-${tone}` : ''}`} role="img" aria-label={`Điểm ${score} trên 100`}>
      <svg viewBox="0 0 104 104">
        <circle className="sh-bg" cx="52" cy="52" r="46" />
        <circle className="sh-fg" cx="52" cy="52" r="46" style={{ strokeDashoffset: offset }} />
      </svg>
      <b className="sh-num">{shown}</b>
    </div>
  );
};

export const Kbd: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <kbd className={`sh-kbd ${className}`}>{children}</kbd>
);

/** Is the viewport phone-sized (design breakpoint 720px)? */
export const useIsPhone = () => {
  const query = '(max-width: 720px)';
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const handler = () => setPhone(mq.matches);
    handler();
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return phone;
};
