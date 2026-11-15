import React from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { useRecorder } from '../../hooks/useRecorder';
import { Button } from '@/components/ui/button';
import { ErrorNote } from './parts';

interface Props {
  maxSeconds: number;
  busy: boolean;
  onFinish: (pcm: ArrayBuffer) => void;
  idleLabel?: string;
}

/** One big record/stop button with a timer and a level bar. Hands the recording to `onFinish` when stopped. */
export const RecordPanel: React.FC<Props> = ({ maxSeconds, busy, onFinish, idleLabel = 'Bắt đầu ghi âm' }) => {
  const recorder = useRecorder(maxSeconds);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {recorder.recording ? (
          <Button type="button" onClick={recorder.stop} className="bg-rose-600 text-white hover:bg-rose-700">
            <Square /> Dừng và chấm điểm
          </Button>
        ) : (
          <Button type="button" size="lg" disabled={busy} onClick={() => void recorder.start(onFinish)}>
            {busy ? <Loader2 className="animate-spin" /> : <Mic />}
            {busy ? 'AI đang chấm…' : idleLabel}
          </Button>
        )}
        {recorder.recording && (
          <span className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-sm font-bold tabular-nums text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300" aria-live="off">
            <span className="size-2 rounded-full bg-rose-500 motion-safe:animate-pulse" aria-hidden />
            {recorder.seconds.toFixed(0)}s / {maxSeconds}s
          </span>
        )}
      </div>
      {recorder.recording && (
        <div className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden="true">
          <div className="h-full rounded-full bg-rose-500 transition-[width] duration-100" style={{ width: `${Math.min(100, recorder.level * 400)}%` }} />
        </div>
      )}
      <ErrorNote message={recorder.error} />
    </div>
  );
};
