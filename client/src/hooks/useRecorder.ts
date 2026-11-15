import { useCallback, useEffect, useRef, useState } from 'react';
import { MicPermissionError, MicUnsupportedError, startMicCapture, type MicCapture } from '../audio/micCapture';

const FRAME_SECONDS = 0.04;

/** Records the microphone as 16 kHz mono PCM16 and hands it back when stopped. Stops itself at `maxSeconds`. */
export const useRecorder = (maxSeconds: number) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState('');
  const micRef = useRef<MicCapture | null>(null);
  const chunks = useRef<ArrayBuffer[]>([]);
  const timer = useRef<number | null>(null);
  const finished = useRef<((pcm: ArrayBuffer) => void) | null>(null);

  const finish = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    micRef.current?.stop();
    micRef.current = null;
    setRecording(false);
    setLevel(0);
    const total = chunks.current.reduce((sum, c) => sum + c.byteLength, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks.current) {
      merged.set(new Uint8Array(chunk), offset);
      offset += chunk.byteLength;
    }
    chunks.current = [];
    finished.current?.(merged.buffer);
    finished.current = null;
  }, []);

  const start = useCallback(async (onDone: (pcm: ArrayBuffer) => void) => {
    setError('');
    setSeconds(0);
    chunks.current = [];
    finished.current = onDone;
    try {
      micRef.current = await startMicCapture((frame) => chunks.current.push(frame));
    } catch (err) {
      finished.current = null;
      setError(err instanceof MicPermissionError || err instanceof MicUnsupportedError ? err.message : 'Không bật được micro.');
      return;
    }
    setRecording(true);
    timer.current = window.setInterval(() => {
      const elapsed = chunks.current.length * FRAME_SECONDS;
      setSeconds(elapsed);
      setLevel(micRef.current?.getLevel() ?? 0);
      if (elapsed >= maxSeconds) finish();
    }, 100);
  }, [finish, maxSeconds]);

  useEffect(() => () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    micRef.current?.stop();
    finished.current = null;
  }, []);

  return { recording, seconds, level, error, start, stop: finish };
};
