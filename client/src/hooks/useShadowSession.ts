import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { isMicSupported, MicPermissionError, MicUnsupportedError, startMicCapture, type MicCapture } from '../audio/micCapture';
import { buildWav, initialShadowState, shadowReducer } from '../components/listening/shadowing/shadowLogic';
import { getShadowSocketUrl, getShadowToken, type ShadowServerMessage } from '../services/shadowing';

const CONNECT_TIMEOUT_MS = 9000;

/**
 * One pronunciation turn at a time over a long-lived WebSocket (`/listening/shadow/ws`).
 * Streams mic PCM16 frames, feeds server events to `shadowReducer`, keeps the learner's last
 * attempt for each sentence as a WAV so it can be played back. Everything is released on unmount.
 */
export const useShadowSession = (sentenceId: string, text: string) => {
  const [state, dispatch] = useReducer(shadowReducer, text, initialShadowState);
  const socketRef = useRef<WebSocket | null>(null);
  const authedRef = useRef(false);
  const micRef = useRef<MicCapture | null>(null);
  const readyRef = useRef(false);
  const turnRef = useRef(0);
  const framesRef = useRef<ArrayBuffer[]>([]);
  const queueRef = useRef<ArrayBuffer[]>([]);
  const connectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptsRef = useRef<Map<string, string>>(new Map());
  const textRef = useRef(text);
  textRef.current = text;
  const idRef = useRef(sentenceId);
  idRef.current = sentenceId;
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [attemptUrl, setAttemptUrl] = useState<string | null>(null);
  const [attemptPlaying, setAttemptPlaying] = useState(false);

  const clearConnectTimer = () => {
    if (connectTimerRef.current) {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  };

  const stopMic = useCallback(() => {
    const mic = micRef.current;
    micRef.current = null;
    mic?.stop();
  }, []);

  const send = (payload: unknown) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  };

  const closeSocket = useCallback(() => {
    const socket = socketRef.current;
    socketRef.current = null;
    authedRef.current = false;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    }
  }, []);

  const saveAttempt = useCallback(() => {
    if (framesRef.current.length === 0) return;
    const blob = new Blob([buildWav(framesRef.current) as BlobPart], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const key = idRef.current;
    const old = attemptsRef.current.get(key);
    if (old) URL.revokeObjectURL(old);
    attemptsRef.current.set(key, url);
    setAttemptUrl(url);
  }, []);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      audio.onended = audio.onpause = null;
      audio.pause();
    }
    setAttemptPlaying(false);
  }, []);

  const endTurn = useCallback(() => {
    clearConnectTimer();
    readyRef.current = false;
    queueRef.current = [];
    stopMic();
  }, [stopMic]);

  const handleMessage = useCallback((raw: MessageEvent) => {
    if (typeof raw.data !== 'string') return;
    let msg: ShadowServerMessage;
    try { msg = JSON.parse(raw.data); } catch { return; }
    switch (msg.type) {
      case 'ready': {
        clearConnectTimer();
        readyRef.current = true;
        dispatch({ type: 'ready' });
        const socket = socketRef.current;
        if (socket?.readyState === WebSocket.OPEN) {
          queueRef.current.forEach((frame) => socket.send(frame));
        }
        queueRef.current = [];
        break;
      }
      case 'partial':
        dispatch({ type: 'partial', cursor: msg.cursor, heard: msg.heard, words: msg.words || [] });
        break;
      case 'final':
        endTurn();
        saveAttempt();
        dispatch({ type: 'final', score: msg.score, duration: msg.duration, heard: msg.heard, words: msg.words || [] });
        break;
      case 'timeout':
        endTurn();
        dispatch({ type: 'timeout' });
        break;
      case 'error':
        endTurn();
        dispatch({ type: 'error', code: msg.code || 'error', message: msg.message });
        if (msg.code && msg.code !== 'frame_too_large' && msg.code !== 'audio_too_long') closeSocket();
        break;
      default:
        break;
    }
  }, [closeSocket, endTurn, saveAttempt]);

  const openSocket = useCallback(() => {
    const turn = turnRef.current;
    const existing = socketRef.current;
    if (existing && existing.readyState === WebSocket.OPEN && authedRef.current) {
      send({ type: 'start', text: textRef.current });
      return;
    }
    closeSocket();
    const socket = new WebSocket(getShadowSocketUrl());
    socket.binaryType = 'arraybuffer';
    socketRef.current = socket;
    socket.onopen = () => {
      if (turn !== turnRef.current) return;
      authedRef.current = true;
      socket.send(JSON.stringify({ type: 'start', token: getShadowToken(), text: textRef.current }));
    };
    socket.onmessage = handleMessage;
    socket.onclose = () => {
      socketRef.current = null;
      authedRef.current = false;
      endTurn();
      dispatch({ type: 'socket_closed' });
    };
    socket.onerror = () => {
      endTurn();
      dispatch({ type: 'error', code: 'connect_failed' });
    };
  }, [closeSocket, endTurn, handleMessage]);

  const start = useCallback(async () => {
    if (state.phase === 'connecting' || state.phase === 'listening' || state.phase === 'scoring') return;
    if (!isMicSupported()) {
      dispatch({ type: 'error', code: 'mic_unsupported' });
      return;
    }
    stopPlayback();
    turnRef.current += 1;
    const turn = turnRef.current;
    framesRef.current = [];
    queueRef.current = [];
    readyRef.current = false;
    dispatch({ type: 'start' });
    connectTimerRef.current = setTimeout(() => {
      if (turn !== turnRef.current || readyRef.current) return;
      endTurn();
      closeSocket();
      dispatch({ type: 'error', code: 'connect_failed' });
    }, CONNECT_TIMEOUT_MS);
    // The socket opens while the browser may still be asking for the microphone; frames wait in a queue.
    openSocket();
    try {
      const mic = await startMicCapture((pcm) => {
        if (turn !== turnRef.current) return;
        framesRef.current.push(pcm);
        const socket = socketRef.current;
        if (readyRef.current && socket?.readyState === WebSocket.OPEN) socket.send(pcm);
        else queueRef.current.push(pcm);
      });
      if (turn !== turnRef.current) {
        mic.stop();
        return;
      }
      micRef.current = mic;
    } catch (error) {
      if (turn !== turnRef.current) return;
      endTurn();
      closeSocket();
      const code = error instanceof MicUnsupportedError
        ? 'mic_unsupported'
        : error instanceof MicPermissionError && /micro trên/.test(error.message) ? 'mic_none' : 'mic_denied';
      dispatch({ type: 'error', code });
    }
  }, [closeSocket, endTurn, openSocket, state.phase, stopPlayback]);

  /** The learner is done talking: ask for the final score. */
  const stop = useCallback(() => {
    if (state.phase !== 'listening' && state.phase !== 'connecting') return;
    if (!readyRef.current) {
      // Nothing has been scored yet: drop the turn instead of waiting for a result that never comes.
      turnRef.current += 1;
      endTurn();
      if (socketRef.current?.readyState === WebSocket.OPEN) send({ type: 'cancel' });
      dispatch({ type: 'cancel' });
      return;
    }
    stopMic();
    send({ type: 'stop' });
    dispatch({ type: 'stop' });
  }, [endTurn, state.phase, stopMic]);

  const cancel = useCallback(() => {
    turnRef.current += 1;
    endTurn();
    if (socketRef.current?.readyState === WebSocket.OPEN) send({ type: 'cancel' });
    dispatch({ type: 'cancel' });
  }, [endTurn]);

  /** Leave Shadowing: drop any turn and close the socket (it is reopened on the next turn). */
  const release = useCallback(() => {
    turnRef.current += 1;
    endTurn();
    closeSocket();
    dispatch({ type: 'cancel' });
  }, [closeSocket, endTurn]);

  const playAttempt = useCallback(() => {
    const url = attemptsRef.current.get(idRef.current);
    if (!url) return;
    if (audioRef.current) {
      stopPlayback();
      return;
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = audio.onpause = () => {
      if (audioRef.current === audio) audioRef.current = null;
      setAttemptPlaying(false);
    };
    setAttemptPlaying(true);
    void audio.play().catch(() => setAttemptPlaying(false));
  }, [stopPlayback]);

  const getLevel = useCallback(() => micRef.current?.getLevel() ?? 0, []);

  // New sentence (or new text): drop any running turn, show the idle sentence and this sentence's last attempt.
  useEffect(() => {
    turnRef.current += 1;
    endTurn();
    stopPlayback();
    if (socketRef.current?.readyState === WebSocket.OPEN) send({ type: 'cancel' });
    dispatch({ type: 'reset', text });
    setAttemptUrl(attemptsRef.current.get(sentenceId) ?? null);
  }, [sentenceId, text, endTurn, stopPlayback]);

  // Leaving the page or the mode: mic off, socket closed, buffers released.
  useEffect(() => () => {
    turnRef.current += 1;
    clearConnectTimer();
    stopMic();
    closeSocket();
    stopPlayback();
    attemptsRef.current.forEach((url) => URL.revokeObjectURL(url));
    attemptsRef.current.clear();
  }, [closeSocket, stopMic, stopPlayback]);

  return { state, start, stop, cancel, release, getLevel, hasAttempt: Boolean(attemptUrl), playAttempt, attemptPlaying };
};
