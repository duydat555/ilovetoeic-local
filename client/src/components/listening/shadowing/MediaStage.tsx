import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Headphones, Maximize2, Pause, Play } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

export interface SegmentOptions {
  rate?: number;
  /** Called when the segment ends by itself (not when it is stopped by `pause`). */
  onEnd?: () => void;
}

export interface MediaStageHandle {
  /** Play exactly start..end (end null = until the media ends). */
  playSegment: (start: number, end: number | null, options?: SegmentOptions) => void;
  /** Play without an end; the caller follows the time through `onTime`. */
  playFrom: (start: number, options?: { rate?: number }) => void;
  pause: () => void;
  seek: (time: number) => void;
}

interface Props {
  audioUrl?: string;
  /** A video file the browser can play itself (Content Studio uploads): shown instead of the placeholder. */
  videoFileUrl?: string | null;
  youtubeId?: string | null;
  /** Photo for the sentence (TOEIC Part 1): shown behind the controls, with a zoom button. */
  imageUrl?: string;
  badge: string;
  rate: number;
  /** Progress bar spans [timelineStart, timelineStart + timelineTotal] seconds. */
  timelineStart: number;
  timelineTotal: number;
  /** Sentence starts as fractions 0..1 for the tick marks. */
  ticks: number[];
  onTime?: (time: number) => void;
  onPlayingChange?: (playing: boolean) => void;
  onNaturalEnd?: () => void;
  onSeekFraction?: (fraction: number) => void;
  onTogglePlay: () => void;
  onMediaError?: () => void;
  subtitle?: React.ReactNode;
  className?: string;
  /** Exercise modes: a compact audio strip replaces the video (the media keeps playing from the same element). */
  compact?: boolean;
  /** Extra controls at the right end of the strip (speed chips). */
  stripExtra?: React.ReactNode;
  /** Varies the wave shape per sentence. */
  waveSeed?: number;
}

const fmt = (t: number) => {
  const v = Math.max(0, Math.floor(t));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

const isYtEarly = (id?: string | null) => Boolean(id);

let ytApiPromise: Promise<void> | null = null;
export const loadYouTubeApi = (): Promise<void> => {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    if (!document.getElementById('youtube-iframe-api-script')) {
      const tag = document.createElement('script');
      tag.id = 'youtube-iframe-api-script';
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); };
    let waited = 0;
    const timer = setInterval(() => {
      waited += 100;
      if (window.YT?.Player || waited > 10000) { clearInterval(timer); resolve(); }
    }, 100);
  });
  return ytApiPromise;
};

export const MediaStage = forwardRef<MediaStageHandle, Props>(({
  audioUrl, videoFileUrl, youtubeId, imageUrl, badge, rate, timelineStart, timelineTotal, ticks, onTime, onPlayingChange,
  onNaturalEnd, onSeekFraction, onTogglePlay, onMediaError, subtitle, className = '', compact = false, stripExtra, waveSeed = 0,
}, ref) => {
  const audioRef = useRef<HTMLMediaElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytRef = useRef<any>(null);
  const ytReadyRef = useRef(false);
  const ytQueueRef = useRef<Array<() => void>>([]);
  const segRef = useRef<{ end: number | null; onEnd?: () => void } | null>(null);
  const rateRef = useRef(rate);
  const playingRef = useRef(false);
  const [playing, setPlayingState] = useState(false);
  const [time, setTime] = useState(0);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [imageUrl]);
  const isFile = Boolean(videoFileUrl) && !isYtEarly(youtubeId);
  const mediaSrc = isFile ? videoFileUrl || undefined : audioUrl;
  const showImage = Boolean(imageUrl) && !imageFailed && !isYtEarly(youtubeId) && !isFile;
  const cb = useRef({ onTime, onPlayingChange, onNaturalEnd, onMediaError });
  cb.current = { onTime, onPlayingChange, onNaturalEnd, onMediaError };

  const setPlaying = useCallback((value: boolean) => {
    if (playingRef.current === value) return;
    playingRef.current = value;
    setPlayingState(value);
    cb.current.onPlayingChange?.(value);
  }, []);

  const isYt = Boolean(youtubeId);

  const getTime = useCallback((): number => {
    if (isYt) {
      try { return ytRef.current?.getCurrentTime?.() ?? 0; } catch { return 0; }
    }
    return audioRef.current?.currentTime ?? 0;
  }, [isYt]);

  const applyRate = useCallback((value: number) => {
    rateRef.current = value;
    if (isYt) {
      if (ytReadyRef.current) { try { ytRef.current?.setPlaybackRate?.(value); } catch { /* ignore */ } }
    } else if (audioRef.current) {
      audioRef.current.playbackRate = value;
    }
  }, [isYt]);

  useEffect(() => { applyRate(rate); }, [rate, applyRate, youtubeId, mediaSrc]);

  const whenReady = useCallback((fn: () => void) => {
    if (isYt) {
      if (ytReadyRef.current) fn(); else ytQueueRef.current.push(fn);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.readyState >= 1) fn();
    else audio.addEventListener('loadedmetadata', fn, { once: true });
  }, [isYt]);

  const doSeek = useCallback((t: number) => {
    if (isYt) { try { ytRef.current?.seekTo?.(Math.max(0, t), true); } catch { /* ignore */ } }
    else if (audioRef.current) audioRef.current.currentTime = Math.max(0, t);
    setTime(Math.max(0, t));
  }, [isYt]);

  const doPlay = useCallback(() => {
    if (isYt) { try { ytRef.current?.playVideo?.(); } catch { /* ignore */ } setPlaying(true); return; }
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = rateRef.current;
    setPlaying(true);
    void audio.play().catch(() => { setPlaying(false); setFailed(true); cb.current.onMediaError?.(); });
  }, [isYt, setPlaying]);

  const doPause = useCallback(() => {
    if (isYt) { try { ytRef.current?.pauseVideo?.(); } catch { /* ignore */ } }
    else audioRef.current?.pause();
    setPlaying(false);
  }, [isYt, setPlaying]);

  useImperativeHandle(ref, () => ({
    playSegment: (start, end, options) => {
      setFailed(false);
      segRef.current = { end, onEnd: options?.onEnd };
      whenReady(() => {
        applyRate(options?.rate ?? rateRef.current);
        doSeek(start);
        doPlay();
      });
    },
    playFrom: (start, options) => {
      setFailed(false);
      segRef.current = null;
      whenReady(() => {
        applyRate(options?.rate ?? rateRef.current);
        doSeek(start);
        doPlay();
      });
    },
    pause: () => { segRef.current = null; doPause(); },
    seek: (t) => whenReady(() => doSeek(t)),
  }), [applyRate, doPause, doPlay, doSeek, whenReady]);

  // Time follower: reports the clock and ends segments precisely.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const t = getTime();
      setTime(t);
      cb.current.onTime?.(t);
      const seg = segRef.current;
      if (seg && seg.end !== null && t >= seg.end) {
        segRef.current = null;
        doPause();
        seg.onEnd?.();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, getTime, doPause]);

  // New media source: stop whatever was running.
  useEffect(() => {
    segRef.current = null;
    setPlaying(false);
    setFailed(false);
  }, [mediaSrc, youtubeId, setPlaying]);

  // YouTube player (one per video id).
  useEffect(() => {
    if (!youtubeId || !ytHostRef.current) return undefined;
    let cancelled = false;
    ytReadyRef.current = false;
    ytQueueRef.current = [];
    const host = ytHostRef.current;
    const mount = document.createElement('div');
    host.appendChild(mount);
    void loadYouTubeApi().then(() => {
      if (cancelled || !window.YT?.Player) return;
      ytRef.current = new window.YT.Player(mount, {
        videoId: youtubeId,
        width: '100%',
        height: '100%',
        playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, iv_load_policy: 3, playsinline: 1, fs: 0 },
        events: {
          onReady: () => {
            ytReadyRef.current = true;
            try { ytRef.current.setPlaybackRate(rateRef.current); } catch { /* ignore */ }
            const queued = ytQueueRef.current;
            ytQueueRef.current = [];
            queued.forEach((fn) => fn());
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === 1) setPlaying(true);
            else if (e.data === 2) setPlaying(false);
            else if (e.data === 0) {
              setPlaying(false);
              const seg = segRef.current;
              segRef.current = null;
              if (seg?.onEnd) seg.onEnd(); else cb.current.onNaturalEnd?.();
            }
          },
          onError: () => { setFailed(true); cb.current.onMediaError?.(); },
        },
      });
    });
    return () => {
      cancelled = true;
      try { ytRef.current?.destroy?.(); } catch { /* ignore */ }
      ytRef.current = null;
      ytReadyRef.current = false;
      host.innerHTML = '';
    };
  }, [youtubeId, setPlaying]);

  const fraction = timelineTotal > 0 ? Math.min(1, Math.max(0, (time - timelineStart) / timelineTotal)) : 0;

  const handleBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onSeekFraction?.(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
  };

  const bars = Array.from({ length: 44 }, (_, i) => 8 + Math.round((0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + waveSeed))) * Math.sin((i / 43) * Math.PI) * 26));

  return (
    <div
      className={compact ? `sh-card lu-strip ${playing ? 'lu-on' : ''} ${className}` : `sh-video ${playing ? 'sh-playing' : ''} ${className}`}
      data-testid="media-stage" data-compact={compact ? '1' : '0'}
    >
      {isYt ? (
        <div ref={ytHostRef} className={compact ? 'lu-yt-hidden' : 'sh-yt'} aria-hidden="true" />
      ) : compact || isFile ? null : (
        <div className="sh-vplace" aria-hidden="true">
          {showImage && (
            <img src={imageUrl} alt="" className="sh-vimg" onError={() => setImageFailed(true)} draggable={false} />
          )}
          <span className="sh-cover-ring" />
          <span className="sh-cover-top">
            <Headphones className="size-4" />
            <span className={`sh-eq ${playing ? 'on' : ''}`}>{Array.from({ length: 5 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.12}s` }} />)}</span>
          </span>
        </div>
      )}
      {!isYt && mediaSrc && (() => {
        const shared = {
          ref: audioRef as React.Ref<never>,
          src: mediaSrc,
          preload: 'auto' as const,
          onEnded: () => {
            setPlaying(false);
            const seg = segRef.current;
            segRef.current = null;
            if (seg?.onEnd) seg.onEnd(); else cb.current.onNaturalEnd?.();
          },
          onError: () => { setFailed(true); setPlaying(false); cb.current.onMediaError?.(); },
        };
        return isFile ? (
          <video key={mediaSrc} {...shared} playsInline poster={imageUrl || undefined} className={compact ? 'lu-yt-hidden' : 'sh-vfile'} data-testid="stage-video" aria-hidden="true" />
        ) : (
          <audio key={mediaSrc} {...shared} />
        );
      })()}
      {compact ? (
        <>
          <button type="button" className={`lu-splay ${playing ? 'lu-on' : ''}`} aria-label={playing ? 'Tạm dừng' : 'Nghe câu (Space)'} onClick={onTogglePlay} data-testid="strip-play">
            {playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="size-5" fill="currentColor" />}
          </button>
          <div className="lu-swave" aria-hidden="true">
            {bars.map((h, i) => <i key={i} className={i / bars.length < fraction ? 'lu-on' : ''} style={{ height: h }} />)}
          </div>
          <span className="lu-stime sh-num">{fmt(Math.max(0, time - timelineStart))}</span>
          {stripExtra}
          {failed && <span className="lu-sfail" role="status">Không phát được âm thanh. Bạn bấm phát để thử lại.</span>}
        </>
      ) : (
        <>
          <div className="sh-vbadge"><i />{badge}</div>
          {showImage && (
            <button type="button" className="sh-vzoom" aria-label="Phóng to tranh" data-testid="zoom-btn" onClick={() => setZoom(true)}>
              <Maximize2 className="size-4" />
            </button>
          )}
          <div className="sh-vtime sh-num">{fmt(Math.max(0, time - timelineStart))} / {fmt(timelineTotal)}</div>
          <button type="button" className="sh-vplay" aria-label={playing ? 'Tạm dừng' : 'Phát'} onClick={onTogglePlay}>
            <span>{playing ? <Pause className="size-6" fill="currentColor" /> : <Play className="size-6" fill="currentColor" />}</span>
          </button>
          {failed && <div className="sh-vfail" role="status">Không phát được âm thanh. Bạn bấm phát để thử lại.</div>}
          {subtitle}
          <div
            className="sh-vbar"
            role="slider"
            aria-label="Tiến độ bài nghe"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fraction * 100)}
            tabIndex={0}
            onClick={handleBarClick}
          >
            <div className="sh-track">
              <div className="sh-fill" style={{ width: `${fraction * 100}%` }} />
              {ticks.map((t, i) => <i key={i} className="sh-tick" style={{ left: `${t * 100}%` }} />)}
            </div>
          </div>
        </>
      )}
      {showImage && !compact && (
        <Dialog open={zoom} onOpenChange={setZoom}>
          <DialogContent className="sh-zoombody">
            <DialogTitle className="sr-only">Tranh của câu này</DialogTitle>
            <DialogDescription className="sr-only">Ảnh phóng to, bấm ra ngoài hoặc nhấn Esc để đóng.</DialogDescription>
            <img src={imageUrl} alt="Tranh của câu này" className="sh-zoomimg" />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
});
MediaStage.displayName = 'MediaStage';
