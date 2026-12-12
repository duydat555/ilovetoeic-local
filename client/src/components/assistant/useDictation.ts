import { useCallback, useEffect, useRef, useState } from 'react';
import { MicPermissionError, MicUnsupportedError, startMicCapture, type MicCapture } from '@/audio/micCapture';
import { assistantService, ChatHttpError } from '@/services/assistant';
import {
  MAX_DICTATION_BYTES, MIN_DICTATION_BYTES, joinPcm, pcmSeconds, pushWave, transcribeErrorMessage,
} from './voiceHelpers';

export type DictationPhase = 'idle' | 'starting' | 'recording' | 'transcribing';

/**
 * Press the mic, talk, confirm: the recording is turned into text by the server.
 * The text is handed to `onText`; nothing is ever sent to the chat from here.
 */
export const useDictation = (onText: (text: string) => void) => {
  const [phase, setPhase] = useState<DictationPhase>('idle');
  const [bars, setBars] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');

  const micRef = useRef<MicCapture | null>(null);
  const chunksRef = useRef<ArrayBuffer[]>([]);
  const bytesRef = useRef(0);
  const tickRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const phaseRef = useRef<DictationPhase>('idle');
  const runRef = useRef(0);
  // A message that stays forever is noise: it goes away on its own.
  useEffect(() => {
    if (!error) return undefined;
    const id = window.setTimeout(() => setError(''), 9000);
    return () => window.clearTimeout(id);
  }, [error]);

  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const setPhaseBoth = (value: DictationPhase) => { phaseRef.current = value; setPhase(value); };

  const stopCapture = useCallback(() => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    tickRef.current = null;
    micRef.current?.stop();
    micRef.current = null;
  }, []);

  const finish = useCallback(async () => {
    if (phaseRef.current !== 'recording') return;
    const run = runRef.current;
    const bytes = bytesRef.current;
    const pcm = joinPcm(chunksRef.current);
    chunksRef.current = [];
    stopCapture();
    if (bytes < MIN_DICTATION_BYTES) {
      setPhaseBoth('idle');
      setError('Bạn nói hơi ngắn, hãy giữ micro lâu hơn một chút rồi thử lại.');
      return;
    }
    setPhaseBoth('transcribing');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { text } = await assistantService.transcribe(pcm, 'auto', controller.signal);
      if (run !== runRef.current) return;
      if (!text.trim()) setError('Mình chưa nghe rõ, bạn thử nói lại nhé.');
      else onTextRef.current(text.trim());
    } catch (e) {
      if (run !== runRef.current || (e as { name?: string })?.name === 'AbortError') return;
      setError(e instanceof ChatHttpError
        ? transcribeErrorMessage(e.status, e.message)
        : 'Chưa nhận chữ được, bạn thử lại nhé.');
    } finally {
      if (run === runRef.current) {
        abortRef.current = null;
        setPhaseBoth('idle');
      }
    }
  }, [stopCapture]);

  const start = useCallback(async () => {
    if (phaseRef.current !== 'idle') return;
    const run = ++runRef.current;
    setError('');
    setBars([]);
    setSeconds(0);
    chunksRef.current = [];
    bytesRef.current = 0;
    setPhaseBoth('starting');
    try {
      const mic = await startMicCapture((frame) => {
        if (bytesRef.current >= MAX_DICTATION_BYTES) return;
        chunksRef.current.push(frame);
        bytesRef.current += frame.byteLength;
      });
      if (run !== runRef.current) { mic.stop(); return; }
      micRef.current = mic;
      setPhaseBoth('recording');
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let lastBar = 0;
      tickRef.current = window.setInterval(() => {
        const now = performance.now();
        if (now - lastBar >= (reduced ? 400 : 70)) {
          lastBar = now;
          setBars((list) => pushWave(list, micRef.current?.getLevel() ?? 0));
        }
        const s = Math.floor(pcmSeconds(bytesRef.current));
        setSeconds((prev) => (prev === s ? prev : s));
        if (bytesRef.current >= MAX_DICTATION_BYTES) void finish();
      }, reduced ? 100 : 35);
    } catch (e) {
      if (run !== runRef.current) return;
      setPhaseBoth('idle');
      setError(e instanceof MicPermissionError || e instanceof MicUnsupportedError
        ? e.message : 'Chưa bật được micro, bạn thử lại nhé.');
    }
  }, [finish]);

  const cancel = useCallback(() => {
    runRef.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    chunksRef.current = [];
    stopCapture();
    setPhaseBoth('idle');
    setError('');
  }, [stopCapture]);

  useEffect(() => () => {
    runRef.current++;
    abortRef.current?.abort();
    stopCapture();
  }, [stopCapture]);

  return { phase, bars, seconds, error, clearError: () => setError(''), start, confirm: finish, cancel };
};
