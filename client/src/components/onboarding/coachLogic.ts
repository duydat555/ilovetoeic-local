// Pure helpers for CoachMarks (no React, Node-testable).
export interface Box { left: number; top: number; width: number; height: number }
export interface Viewport { width: number; height: number }
export interface Size { width: number; height: number }
export type Side = 'top' | 'bottom' | 'left' | 'right';
export type Placement = Side | 'auto';
export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

export const MOBILE_BREAKPOINT = 640;

/** Target box grown by `padding` and clamped so it stays inside the viewport. */
export function computeRect(target: Box, viewport: Viewport, padding = 8): Box {
  const left = Math.max(0, target.left - padding);
  const top = Math.max(0, target.top - padding);
  const right = Math.min(viewport.width, target.left + target.width + padding);
  const bottom = Math.min(viewport.height, target.top + target.height + padding);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Choose the side of the spotlight where the card fits; falls back to the side with most room. */
export function pickPlacement(rect: Box, viewport: Viewport, cardSize: Size, preferred: Placement = 'auto', gap = 14): Side {
  const room: Record<Side, number> = {
    top: rect.top,
    bottom: viewport.height - (rect.top + rect.height),
    left: rect.left,
    right: viewport.width - (rect.left + rect.width),
  };
  const need: Record<Side, number> = {
    top: cardSize.height + gap, bottom: cardSize.height + gap, left: cardSize.width + gap, right: cardSize.width + gap,
  };
  const fits = (s: Side) => room[s] >= need[s];
  if (preferred !== 'auto' && fits(preferred)) return preferred;
  for (const s of ['bottom', 'top', 'right', 'left'] as Side[]) if (fits(s)) return s;
  return (Object.keys(room) as Side[]).sort((a, b) => room[b] / need[b] - room[a] / need[a])[0];
}

/** Top-left of the card for a side, clamped inside the viewport with a margin. */
export function cardPosition(rect: Box, viewport: Viewport, cardSize: Size, side: Side, gap = 14, margin = 16): { left: number; top: number } {
  let left: number; let top: number;
  if (side === 'top' || side === 'bottom') {
    left = rect.left;
    top = side === 'bottom' ? rect.top + rect.height + gap : rect.top - gap - cardSize.height;
  } else {
    top = rect.top;
    left = side === 'right' ? rect.left + rect.width + gap : rect.left - gap - cardSize.width;
  }
  const maxLeft = Math.max(margin, viewport.width - cardSize.width - margin);
  const maxTop = Math.max(margin, viewport.height - cardSize.height - margin);
  return { left: Math.min(Math.max(margin, left), maxLeft), top: Math.min(Math.max(margin, top), maxTop) };
}

/** Next index (direction +1 / -1) whose step is visible, or -1 when there is none. */
export function nextVisibleIndex(visible: boolean[], from: number, direction: 1 | -1): number {
  for (let i = from + direction; i >= 0 && i < visible.length; i += direction) if (visible[i]) return i;
  return -1;
}

export const storageKeyFor = (key: string) => `toeic_coach_${key}`;

export function isDone(storage: StorageLike | null | undefined, key: string): boolean {
  try { return storage?.getItem(storageKeyFor(key)) === 'done'; } catch { return false; }
}

export function markDone(storage: StorageLike | null | undefined, key: string): void {
  try { storage?.setItem(storageKeyFor(key), 'done'); } catch { /* private mode: ignore */ }
}
