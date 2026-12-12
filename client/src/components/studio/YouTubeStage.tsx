import React, { useEffect, useRef } from 'react';
import { loadYouTubeApi } from '../listening/shadowing/MediaStage';

/**
 * The source video of a YouTube project, embedded in the editor. It stands in for the <audio>/<video> element the editor
 * drives: `mediaRef.current` gets an object with the few members the editor uses (currentTime, paused, play, pause), so
 * the timeline, "Nghe câu này" and loop all play the real video. YouTube's own controls are hidden; the editor's buttons are used.
 */
export const YouTubeStage: React.FC<{
  videoId: string;
  mediaRef: React.MutableRefObject<HTMLMediaElement | null>;
  onPlayingChange: (playing: boolean) => void;
  onReady?: () => void;
}> = ({ videoId, mediaRef, onPlayingChange, onReady }) => {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onPlayingChange, onReady });
  callbacks.current = { onPlayingChange, onReady };

  useEffect(() => {
    const element = host.current;
    if (!element) return undefined;
    let cancelled = false;
    let player: any = null;
    let state = -1;
    const mount = document.createElement('div');
    element.appendChild(mount);
    const adapter = {
      get currentTime() { try { return player?.getCurrentTime?.() ?? 0; } catch { return 0; } },
      set currentTime(t: number) { try { player?.seekTo?.(Math.max(0, t), true); } catch { /* not ready yet */ } },
      get paused() { return state !== 1; },
      play() { try { player?.playVideo?.(); } catch { /* not ready yet */ } return Promise.resolve(); },
      pause() { try { player?.pauseVideo?.(); } catch { /* not ready yet */ } },
    };
    mediaRef.current = adapter as unknown as HTMLMediaElement;
    void loadYouTubeApi().then(() => {
      const YT = (window as any).YT;
      if (cancelled || !YT?.Player) return;
      player = new YT.Player(mount, {
        videoId, width: '100%', height: '100%',
        playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, iv_load_policy: 3, playsinline: 1, fs: 0 },
        events: {
          onReady: () => callbacks.current.onReady?.(),
          onStateChange: (e: { data: number }) => {
            state = e.data;
            callbacks.current.onPlayingChange(e.data === 1);
          },
        },
      });
    });
    return () => {
      cancelled = true;
      if (mediaRef.current === (adapter as unknown as HTMLMediaElement)) mediaRef.current = null;
      try { player?.destroy?.(); } catch { /* ignore */ }
      element.innerHTML = '';
    };
  }, [videoId, mediaRef]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black" data-testid="youtube-stage">
      <div ref={host} className="absolute inset-0 [&_iframe]:size-full [&_iframe]:border-0 [&_iframe]:pointer-events-none" />
    </div>
  );
};
