import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { formatTime, moveSegment, resizeSegment, rulerStep, type Segment } from './timelineLogic';

interface Props {
  duration: number;
  segments: Segment[];
  selectedId: string | null;
  currentTime: number;
  pxPerSecond: number;
  peaks: number[] | null;
  following: boolean;
  readOnly?: boolean;
  onSelect: (id: string | null) => void;
  onSeek: (time: number) => void;
  /** Called with the new list while dragging (not yet an undo step). */
  onPreview: (next: Segment[]) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

const HANDLE = 10;
const WAVE_HEIGHT = 56;
const TRACK_HEIGHT = 60;
const RULER_HEIGHT = 26;

type Drag = { kind: 'move' | 'start' | 'end' | 'scrub'; id: string; originX: number; base: Segment[] };

export const Timeline: React.FC<Props> = ({
  duration, segments, selectedId, currentTime, pxPerSecond, peaks, following, readOnly, onSelect, onSeek, onPreview, onDragStart, onDragEnd,
}) => {
  const scroller = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const width = Math.max(duration * pxPerSecond, 320);

  const timeAt = useCallback((clientX: number) => {
    const rect = surface.current?.getBoundingClientRect();
    return rect ? Math.min(duration, Math.max(0, (clientX - rect.left) / pxPerSecond)) : 0;
  }, [duration, pxPerSecond]);

  // Waveform: drawn once per size change; the browser stretches it to the real width.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ratio = window.devicePixelRatio || 1;
    const drawWidth = Math.min(Math.round(width), 8000);
    el.width = drawWidth * ratio;
    el.height = WAVE_HEIGHT * ratio;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, drawWidth, WAVE_HEIGHT);
    if (!peaks) return;
    ctx.fillStyle = getComputedStyle(el).color;
    for (let x = 0; x < drawWidth; x += 2) {
      const peak = peaks[Math.min(peaks.length - 1, Math.floor((x / drawWidth) * peaks.length))] ?? 0;
      const h = Math.max(1, peak * (WAVE_HEIGHT - 6));
      ctx.fillRect(x, (WAVE_HEIGHT - h) / 2, 1.4, h);
    }
  }, [peaks, width]);

  // Keep the playhead in view while playing.
  useEffect(() => {
    const box = scroller.current;
    if (!box || !following) return;
    const x = currentTime * pxPerSecond;
    if (x < box.scrollLeft + 24 || x > box.scrollLeft + box.clientWidth - 48) box.scrollLeft = Math.max(0, x - box.clientWidth * 0.3);
  }, [currentTime, following, pxPerSecond]);

  const begin = (event: React.PointerEvent, kind: Drag['kind'], id: string) => {
    if (readOnly && kind !== 'scrub') return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { kind, id, originX: event.clientX, base: segments };
    if (kind !== 'scrub') {
      onSelect(id);
      onDragStart();
    }
    event.stopPropagation();
  };

  const move = (event: React.PointerEvent) => {
    const current = drag.current;
    if (!current) return;
    if (current.kind === 'scrub') {
      onSeek(timeAt(event.clientX));
      return;
    }
    const delta = (event.clientX - current.originX) / pxPerSecond;
    if (current.kind === 'move') {
      onPreview(moveSegment(current.base, current.id, delta, duration));
    } else {
      const seg = current.base.find((s) => s.id === current.id);
      if (seg) onPreview(resizeSegment(current.base, current.id, current.kind, (current.kind === 'start' ? seg.start : seg.end) + delta, duration));
    }
  };

  const end = () => {
    const current = drag.current;
    drag.current = null;
    if (current && current.kind !== 'scrub') onDragEnd();
  };

  const nudge = (event: React.KeyboardEvent, seg: Segment) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(seg.id);
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !readOnly) {
      event.preventDefault();
      const step = (event.shiftKey ? 1 : 0.1) * (event.key === 'ArrowLeft' ? -1 : 1);
      onDragStart();
      onPreview(moveSegment(segments, seg.id, step, duration));
      onDragEnd();
    }
  };

  const ticks = useMemo(() => {
    const step = rulerStep(pxPerSecond);
    const out: number[] = [];
    for (let t = 0; t <= duration; t += step) out.push(t);
    return out;
  }, [duration, pxPerSecond]);

  return (
    <div ref={scroller} className="overflow-x-auto rounded-2xl border border-line bg-surface-elevated/60" role="group" aria-label="Dòng thời gian của các câu">
      <div
        ref={surface}
        className="relative select-none"
        style={{ width, height: RULER_HEIGHT + WAVE_HEIGHT + TRACK_HEIGHT + 8 }}
        onPointerDown={(e) => {
          onSeek(timeAt(e.clientX));
          onSelect(null);
          drag.current = { kind: 'scrub', id: '', originX: e.clientX, base: segments };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <div className="absolute inset-x-0 top-0 border-b border-line text-[11px] text-content-muted" style={{ height: RULER_HEIGHT }}>
          {ticks.map((t) => (
            <span key={t} className="absolute top-0 h-full border-l border-line pl-1 leading-[26px]" style={{ left: t * pxPerSecond }}>
              {formatTime(t)}
            </span>
          ))}
        </div>

        <canvas
          ref={canvas}
          aria-hidden="true"
          className="absolute left-0 text-brand-500/40"
          style={{ top: RULER_HEIGHT, width, height: WAVE_HEIGHT }}
        />

        <div className="absolute inset-x-0" style={{ top: RULER_HEIGHT + WAVE_HEIGHT + 4, height: TRACK_HEIGHT }}>
          {segments.map((seg, index) => {
            const selected = seg.id === selectedId;
            const incomplete = !seg.text.trim() || !seg.translation.trim() || seg.words.length === 0;
            const left = seg.start * pxPerSecond;
            const blockWidth = Math.max(6, (seg.end - seg.start) * pxPerSecond);
            return (
              <div
                key={seg.id}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`Câu ${index + 1}, từ ${formatTime(seg.start)} đến ${formatTime(seg.end)}${incomplete ? ', còn thiếu' : ''}`}
                onKeyDown={(e) => nudge(e, seg)}
                onPointerDown={(e) => { if (e.pointerType === 'touch') { onSelect(seg.id); e.stopPropagation(); } else begin(e, 'move', seg.id); }}
                className={[
                  'absolute top-0 flex h-full cursor-grab items-center overflow-hidden rounded-lg border px-2 text-xs font-semibold outline-none transition-colors',
                  selected ? 'z-10 border-brand-600 bg-brand-100 text-brand-900 ring-2 ring-brand-500 dark:bg-brand-500/30 dark:text-brand-50'
                    : incomplete ? 'border-dashed border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-100'
                      : 'border-brand-300 bg-brand-50 text-brand-800 hover:bg-brand-100 dark:border-brand-700 dark:bg-brand-500/15 dark:text-brand-100',
                  'focus-visible:ring-2 focus-visible:ring-brand-500',
                ].join(' ')}
                style={{ left, width: blockWidth, touchAction: 'pan-x' }}
              >
                {!readOnly && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 cursor-ew-resize bg-brand-500/30 hover:bg-brand-500/60"
                    style={{ width: HANDLE, touchAction: 'none' }}
                    onPointerDown={(e) => begin(e, 'start', seg.id)}
                  />
                )}
                <span className="pointer-events-none mx-2 truncate">
                  <b className="mr-1">{index + 1}</b>{seg.text || '(trống)'}
                </span>
                {!readOnly && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 right-0 cursor-ew-resize bg-brand-500/30 hover:bg-brand-500/60"
                    style={{ width: HANDLE, touchAction: 'none' }}
                    onPointerDown={(e) => begin(e, 'end', seg.id)}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="pointer-events-none absolute top-0 z-20 w-px bg-rose-500" style={{ left: currentTime * pxPerSecond, height: '100%' }}>
          <span className="absolute -left-[5px] top-0 size-[11px] rotate-45 bg-rose-500" />
        </div>
      </div>
    </div>
  );
};
