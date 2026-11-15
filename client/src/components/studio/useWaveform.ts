import { useEffect, useState } from 'react';

const BUCKETS = 3000;
const MAX_BYTES = 80 * 1024 * 1024;     // decoding very large files in the browser is slow; skip the picture, keep the editor

/** Loudness peaks (0..1) of an audio or video file, for drawing the waveform. null while loading or if it cannot be decoded. */
export const useWaveform = (url?: string | null) => {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    setPeaks(null);
    setLoading(true);
    (async () => {
      try {
        const response = await fetch(url);
        const length = Number(response.headers.get('content-length') || 0);
        if (!response.ok || length > MAX_BYTES) return;
        const context = new AudioContext();
        try {
          const buffer = await context.decodeAudioData(await response.arrayBuffer());
          const data = buffer.getChannelData(0);
          const size = Math.max(1, Math.floor(data.length / BUCKETS));
          const out: number[] = [];
          for (let b = 0; b < BUCKETS; b += 1) {
            let peak = 0;
            const from = b * size;
            const to = Math.min(data.length, from + size);
            for (let i = from; i < to; i += Math.max(1, Math.floor(size / 40))) peak = Math.max(peak, Math.abs(data[i]));
            out.push(peak);
          }
          const top = Math.max(...out, 0.01);
          if (!cancelled) setPeaks(out.map((p) => p / top));
        } finally {
          void context.close();
        }
      } catch {
        // No waveform is fine: the segments and the player still work.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [url]);

  return { peaks, loading };
};
