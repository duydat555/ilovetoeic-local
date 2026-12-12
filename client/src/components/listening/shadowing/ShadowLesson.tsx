import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, BookMarked, ChevronDown, ChevronLeft, ChevronRight, EyeOff, HelpCircle, Languages, Layers, LayoutGrid, MoreHorizontal,
  Repeat, RotateCcw, SlidersHorizontal, ArrowDown, Volume2, VolumeX, X,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useShadowSession } from '../../../hooks/useShadowSession';
import { listeningService, type SentenceVocabItem } from '../../../services/listening';
import { vocabularyService } from '../../../services/vocabulary';
import { soundFX } from '../../../utils/soundEffects';
import type { ListeningSentence, ListeningSet, WordTranslation } from '../../../types';
import { BoneyardSkeleton } from '../../common/BoneyardSkeleton';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../ui/sheet';
import { DictationFillBlankMode } from '../modes/DictationFillBlankMode';
import { MeaningSelectMode } from '../modes/MeaningSelectMode';
import { WordSelectMode } from '../modes/WordSelectMode';
import { ListenCheckMode } from '../modes/ListenCheckMode';
import { ListenTranscribeMode } from '../modes/ListenTranscribeMode';
import { ModeHead, ModeIcon, type QuizHandle } from '../modes/QuizParts';
import { MediaStage, type MediaStageHandle } from './MediaStage';
import { ShadowCard } from './ShadowCard';
import {
  GridSheet, GroupFilter, SentenceList, Subtitle, VocabCard,
  type AddState, type SubMode, type VocabState,
} from './LessonParts';
import { Kbd, Seg, useIsPhone } from './parts';
import {
  MODES, PRIMARY_MODES, SECONDARY_GROUPS, deriveGroups, isPrimaryMode, modeKeys, routeKey, usesAudioStrip, visibleIndexes,
  type LessonMode,
} from './lessonModes';
import {
  activeWordAt, clampExtend, isPass, matchVocabWords, resolveWordTimings, splitWords,
  isPlayableVideoFile,
} from './shadowLogic';

export function getYouTubeId(url?: string | null): string | null {
  if (!url) return null;
  const match = url.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
  return match && match[2].length === 11 ? match[2] : null;
}

const SPEEDS = [0.5, 0.75, 1, 1.25];
const REPS = [1, 2, 3, 5];
const SETTINGS_KEY = 'toeic_shadow_settings';

interface LessonSettings {
  auto: boolean;
  sub: boolean;
  hideUntilPass: boolean;
  tr: boolean;
}

const DEFAULT_SETTINGS: LessonSettings = { auto: false, sub: true, hideUntilPass: false, tr: true };

const loadSettings = (): LessonSettings => {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

const fmt = (t: number) => {
  const v = Math.max(0, Math.floor(t));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

export interface ShadowLessonProps {
  setData: ListeningSet;
  sentences: ListeningSentence[];
  mode: LessonMode;
  index: number;
  onIndexChange: (index: number) => void;
  onModeChange: (mode: LessonMode) => void;
  onExit: () => void;
  /** Sentences that count as passed in the current mode. */
  passed: Set<string>;
  /** Best 0-100 score per sentence (Shadowing). */
  scores: Record<string, number>;
  /** Passed sentences per mode, for the counts in the "Luyện thêm" menu. */
  modeCounts: Partial<Record<LessonMode, number | null>>;
  /** A sentence of an exercise mode was passed (score as before: 1-10). */
  onComplete: (score: number, hintCount: number) => void;
  onReset: (sentenceId: string) => void;
  /** Saves the score; resolves to the XP granted (0 when none). */
  onShadowResult: (sentence: ListeningSentence, index: number, score: number) => Promise<number>;
  onOpenNotes: (word?: string) => void;
  /** Removes the progress of the current mode (the shell asks for confirmation first). */
  onResetProgress: () => void;
  /** Lets the page render the first-visit tour once the lesson is on screen. */
  onShowGuide?: () => void;
  guideSlot?: React.ReactNode;
}

/* ---------------- "Luyện thêm": popover on desktop, bottom sheet on phone ---------------- */

const MoreList: React.FC<{
  mode: LessonMode;
  counts: Partial<Record<LessonMode, number | null>>;
  total: number;
  onPick: (m: LessonMode) => void;
}> = ({ mode, counts, total, onPick }) => {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next].focus();
  };
  return (
    <div ref={ref} role="menu" aria-label="Luyện thêm" className="lu-mp" onKeyDown={onKeyDown} data-testid="more-menu">
      {SECONDARY_GROUPS.map((g) => (
        <div className="lu-mp-g" key={g.title} role="group" aria-label={g.title}>
          <span className="sh-eyebrow">{g.title}</span>
          {g.modes.map((id) => {
            const m = MODES[id];
            const done = counts[id];
            return (
              <button
                key={id} type="button" role="menuitem" className="lu-mp-i" aria-current={mode === id} data-mode={id}
                onClick={() => onPick(id)}
              >
                <span className="lu-ic"><ModeIcon mode={id} className="size-5" /></span>
                <span className="lu-tx"><b>{m.name}</b><small>{m.desc}</small></span>
                {typeof done === 'number' && <span className="lu-pc sh-num" aria-label={`${done} trên ${total} câu`}>{done}/{total}</span>}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
};

const ConfirmDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}> = ({ open, onOpenChange, title, body, confirmLabel, danger, onConfirm }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="lu-confirm" hideClose>
      <DialogTitle className="lu-confirm-t">{title}</DialogTitle>
      <DialogDescription className="lu-confirm-d">{body}</DialogDescription>
      <div className="lu-confirm-a">
        <button type="button" className="sh-btn" onClick={() => onOpenChange(false)} data-testid="confirm-cancel">Để sau</button>
        <button
          type="button" className={`sh-btn sh-primary ${danger ? 'lu-danger' : ''}`} data-testid="confirm-ok"
          onClick={() => { onOpenChange(false); onConfirm(); }}
        >{confirmLabel}</button>
      </div>
    </DialogContent>
  </Dialog>
);

export const ShadowLesson: React.FC<ShadowLessonProps> = ({
  setData, sentences, mode, index, onIndexChange, onModeChange, onExit, passed, scores, modeCounts,
  onComplete, onReset, onShadowResult, onOpenNotes, onResetProgress, onShowGuide, guideSlot,
}) => {
  const { user } = useAuth();
  const phone = useIsPhone();
  const total = sentences.length;
  const sentence = sentences[index];
  const meta = MODES[mode];
  const continuous = Boolean(meta.continuous);
  const strip = usesAudioStrip(mode);
  const secondary = !isPrimaryMode(mode);

  /* ---------- settings ---------- */
  const [settings, setSettings] = useState<LessonSettings>(loadSettings);
  const updateSettings = (patch: Partial<LessonSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* storage may be blocked */ }
      return next;
    });
  };
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const [speed, setSpeed] = useState(1);
  const [rep, setRep] = useState(1);
  const [subMode, setSubMode] = useState<SubMode>('both');
  const [loopOne, setLoopOne] = useState(false);
  const [mask, setMask] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [sfx, setSfx] = useState(() => soundFX.isEnabled());
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  /* ---------- groups (Part 1-4) ---------- */
  const groups = useMemo(() => deriveGroups(sentences), [sentences]);
  const [group, setGroup] = useState<number | null>(null);
  const visible = useMemo(() => visibleIndexes(sentences, groups.length ? group : null), [sentences, groups.length, group]);
  // Moving to a sentence outside the chosen group (arrows, playback) follows it instead of hiding the current row.
  useEffect(() => {
    if (group !== null && sentence && (sentence.groupIndex || 1) !== group) setGroup(sentence.groupIndex || 1);
  }, [sentence, group]);

  /* ---------- exercises: wrong answers of this visit (shown in the list) ---------- */
  const [wrongMap, setWrongMap] = useState<Record<string, string[]>>({});
  const wrongSet = useMemo(() => new Set(wrongMap[mode] || []), [wrongMap, mode]);
  const recordAttempt = useCallback((id: string, correct: boolean) => {
    setWrongMap((prev) => {
      const cur = new Set(prev[mode] || []);
      if (correct) cur.delete(id); else cur.add(id);
      return { ...prev, [mode]: Array.from(cur) };
    });
  }, [mode]);

  /* ---------- sentence data ---------- */
  const words = useMemo(() => splitWords(sentence?.text ?? ''), [sentence?.text]);
  const youtubeId = getYouTubeId(sentence?.videoUrl);
  const audioUrl = sentence?.audioUrl || setData.audioUrl;
  // A video file the browser plays itself (a Content Studio upload); YouTube links go through `youtubeId`.
  const videoFileUrl = !youtubeId && sentence?.videoUrl && isPlayableVideoFile(sentence.videoUrl) ? sentence.videoUrl : null;
  const hasMedia = Boolean(youtubeId || videoFileUrl || audioUrl);
  const shared = useMemo(() => {
    const key = (s: ListeningSentence) => `${getYouTubeId(s.videoUrl) || ''}|${s.audioUrl || setData.audioUrl || ''}`;
    return sentences.length > 0 && sentences.every((s) => key(s) === key(sentences[0]));
  }, [sentences, setData.audioUrl]);

  const [extend, setExtend] = useState<Record<string, number>>({});

  const getRange = useCallback((i: number, extendMap: Record<string, number>): { a: number; b: number | null } => {
    const s = sentences[i];
    const prev = sentences[i - 1];
    const next = sentences[i + 1];
    const lower = shared && prev ? (prev.endTime ?? prev.startTime) : 0;
    let a = Math.max(lower, s.startTime - 0.06);
    if (a > s.startTime) a = s.startTime;
    let b: number | null = null;
    if (s.endTime !== null && s.endTime !== undefined) {
      const ext = extendMap[s.id] || 0;
      const upper = shared && next ? next.startTime : Infinity;
      b = ext > 0 ? s.endTime + ext : Math.min(upper, s.endTime + 0.08);
      if (b < s.endTime) b = s.endTime;
    }
    return { a, b };
  }, [sentences, shared]);

  const timings = useMemo(() => {
    if (!sentence) return [];
    const start = sentence.startTime;
    const end = sentence.endTime ?? start + Math.max(1.2, words.length * 0.42);
    return resolveWordTimings(words, sentence.words, start, end + (extend[sentence.id] || 0));
  }, [sentence, words, extend]);

  /* ---------- live refs for timers and key handlers ---------- */
  const stageRef = useRef<MediaStageHandle>(null);
  const quizRef = useRef<QuizHandle>(null);
  const runToken = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const followRef = useRef(false);
  const afterIndexRef = useRef<(() => void) | null>(null);
  const playKindRef = useRef<'model' | 'watch' | null>(null);
  const [playKind, setPlayKindState] = useState<'model' | 'watch' | null>(null);
  const [activeWord, setActiveWord] = useState(-1);
  const [repInfo, setRepInfo] = useState<{ k: number; n: number } | null>(null);
  const setKind = (k: 'model' | 'watch' | null) => { playKindRef.current = k; setPlayKindState(k); };

  const session = useShadowSession(sentence?.id ?? '', sentence?.text ?? '');
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const phase = session.state.phase;

  const live = useRef({ sentences, index, extend, speed, rep, scope, mode, settings, shared, hasMedia, timings, total, loopOne, strip });
  live.current = { sentences, index, extend, speed, rep, scope, mode, settings, shared, hasMedia, timings, total, loopOne, strip };

  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };

  const stopPlayback = useCallback(() => {
    runToken.current += 1;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    stageRef.current?.pause();
    setKind(null);
    setActiveWord(-1);
    setRepInfo(null);
  }, []);

  const goTo = useCallback((i: number) => {
    const next = Math.max(0, Math.min(live.current.total - 1, i));
    if (next === live.current.index) return;
    onIndexChange(next);
  }, [onIndexChange]);

  const playModelFor = useCallback((i: number, opts: { loops?: number; thenMic?: boolean; range?: { a: number; b: number } } = {}) => {
    const L = live.current;
    if (!L.hasMedia) { showToast('Bài này chưa có âm thanh để nghe.'); return; }
    const s = sessionRef.current.state.phase;
    if (s === 'listening' || s === 'connecting') sessionRef.current.cancel();
    stopPlayback();
    const token = runToken.current;
    setKind('model');
    // The exercise modes play the sentence once per press (no auto-repeat controls there).
    const loops = opts.loops ?? (L.strip ? 1 : L.rep);
    const range = opts.range ?? getRange(i, L.extend);
    const run = (k: number) => {
      if (token !== runToken.current) return;
      setRepInfo(loops > 1 ? { k, n: loops } : null);
      setActiveWord(-1);
      stageRef.current?.playSegment(range.a, range.b, {
        rate: live.current.speed,
        onEnd: () => {
          if (token !== runToken.current) return;
          if (k < loops) { later(() => run(k + 1), 350); return; }
          setKind(null);
          setActiveWord(-1);
          setRepInfo(null);
          if (opts.thenMic) void sessionRef.current.start();
        },
      });
    };
    run(1);
  }, [getRange, showToast, stopPlayback]);

  const playWatchFrom = useCallback((from: number) => {
    const L = live.current;
    if (!L.hasMedia) { showToast('Bài này chưa có âm thanh để nghe.'); return; }
    stopPlayback();
    const token = runToken.current;
    setKind('watch');
    if (L.shared) {
      stageRef.current?.playFrom(getRange(from, L.extend).a, { rate: L.speed });
      return;
    }
    const seq = (i: number) => {
      if (token !== runToken.current) return;
      const { a, b } = getRange(i, live.current.extend);
      stageRef.current?.playSegment(a, b, {
        rate: live.current.speed,
        onEnd: () => {
          if (token !== runToken.current) return;
          if (live.current.loopOne) { later(() => seq(i), 250); return; }
          if (i < live.current.total - 1) {
            later(() => {
              if (token !== runToken.current) return;
              followRef.current = true;
              afterIndexRef.current = () => seq(i + 1);
              onIndexChange(i + 1);
            }, 250);
          } else stopPlayback();
        },
      });
    };
    seq(from);
  }, [getRange, onIndexChange, showToast, stopPlayback]);

  const togglePlay = useCallback(() => {
    if (playKindRef.current) { stopPlayback(); return; }
    if (MODES[live.current.mode].continuous) playWatchFrom(live.current.index);
    else playModelFor(live.current.index);
  }, [playModelFor, playWatchFrom, stopPlayback]);

  const handleTime = useCallback((time: number) => {
    const L = live.current;
    const kind = playKindRef.current;
    if (!kind) return;
    if (kind === 'watch' && L.shared) {
      const cur = L.sentences[L.index];
      if (L.loopOne && cur?.endTime && time >= cur.endTime) {
        stageRef.current?.seek(getRange(L.index, L.extend).a);
        return;
      }
      let at = 0;
      for (let i = 0; i < L.sentences.length; i++) {
        if (L.sentences[i].startTime <= time + 0.08) at = i; else break;
      }
      const last = L.sentences[L.sentences.length - 1];
      if (at === L.sentences.length - 1 && last.endTime && time > last.endTime + 0.4) { stopPlayback(); return; }
      if (at !== L.index) {
        followRef.current = true;
        onIndexChange(at);
        return;
      }
    }
    setActiveWord(activeWordAt(L.timings, time));
  }, [getRange, onIndexChange, stopPlayback]);

  /* ---------- navigation side effects ---------- */
  const [selWord, setSelWord] = useState<number | null>(null);
  useEffect(() => {
    setSelWord(null);
    if (followRef.current) {
      followRef.current = false;
      setActiveWord(-1);
      const after = afterIndexRef.current;
      afterIndexRef.current = null;
      after?.();
      return;
    }
    stopPlayback();
  }, [index, stopPlayback]);

  useEffect(() => {
    stopPlayback();
    if (mode === 'shadowing') sessionRef.current.cancel(); else sessionRef.current.release();
    setScope('one');
    setSelWord(null);
    setLoopOne(false);
  }, [mode, stopPlayback]);

  useEffect(() => () => {
    runToken.current += 1;
    timers.current.forEach(clearTimeout);
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  /* ---------- shadowing result handling ---------- */
  const [xp, setXp] = useState(0);
  const [xpPop, setXpPop] = useState<{ id: number; n: number } | null>(null);
  const [revealId, setRevealId] = useState<string | null>(null);
  const handledTurn = useRef(0);
  const { score: finalScore, turn: finalTurn } = session.state;
  useEffect(() => {
    if (mode !== 'shadowing' || phase !== 'result' || finalScore === null) return;
    if (handledTurn.current === finalTurn) return;
    handledTurn.current = finalTurn;
    const L = live.current;
    const s = L.sentences[L.index];
    const wasPassed = passed.has(s.id);
    const okNow = isPass(finalScore);
    if (okNow) {
      try { soundFX.playCorrect(); } catch { /* audio may be locked */ }
      if (!wasPassed) setRevealId(s.id);
    }
    void onShadowResult(s, L.index, finalScore).then((gain) => {
      if (gain > 0) {
        setXp((x) => x + gain);
        setXpPop({ id: Date.now(), n: gain });
        later(() => setXpPop(null), 1150);
      }
    });
    const firstBad = session.state.words.find((w) => w.state === 'bad');
    if (firstBad) later(() => setSelWord(firstBad.i), 900);
    later(() => document.querySelector('[data-testid="result-wrap"]')?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    }), 380);
    const advance = okNow && L.index < L.total - 1 && (L.scope === 'all' || L.settings.auto);
    if (advance) {
      const nextIdx = L.index + 1;
      later(() => {
        followRef.current = true;
        // "Cả bài" honours the Tự lặp count for every sentence (it used to force 1 play after the first sentence).
        afterIndexRef.current = L.scope === 'all' ? () => playModelFor(nextIdx, { thenMic: true }) : null;
        onIndexChange(nextIdx);
      }, L.scope === 'all' ? 1500 : 2000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, finalTurn, finalScore, mode]);

  // First red word is explained automatically when the result opens; a new turn clears the selection.
  useEffect(() => { if (phase !== 'result') setSelWord(null); }, [phase]);

  /* ---------- vocabulary ---------- */
  const [vocab, setVocab] = useState<Record<string, VocabState>>({});
  const [added, setAdded] = useState<Record<string, AddState>>({});
  // Exercises keep the answer out of sight until the sentence is passed.
  const vocabLocked = (mode === 'dictation' || mode === 'mean_select' || mode === 'word_select' || mode === 'listen_check' || mode === 'transcribe')
    && !passed.has(sentence?.id ?? '');
  const sentenceId = sentence?.id;
  const vocabStarted = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!sentenceId || vocabLocked || vocabStarted.current.has(sentenceId)) return;
    vocabStarted.current.add(sentenceId);
    setVocab((prev) => ({ ...prev, [sentenceId]: { status: 'loading', items: [] } }));
    void listeningService.getSentenceVocab(sentenceId)
      .then((items) => setVocab((prev) => ({ ...prev, [sentenceId]: { status: 'ok', items } })))
      .catch(() => setVocab((prev) => ({ ...prev, [sentenceId]: { status: 'error', items: [] } })));
  }, [sentenceId, vocabLocked]);

  const currentVocab = sentenceId ? vocab[sentenceId] : undefined;
  const vocabItems = currentVocab?.status === 'ok' ? currentVocab.items : [];
  const vocabMatch = useMemo(() => matchVocabWords(words, vocabItems.map((v) => v.term)), [words, vocabItems]);

  const handleAdd = useCallback(async (item: SentenceVocabItem) => {
    const key = item.term.toLowerCase();
    if (!user?.id) { showToast('Bạn cần đăng nhập để tạo thẻ.'); return; }
    setAdded((prev) => ({ ...prev, [key]: 'adding' }));
    const translation: WordTranslation = {
      sourceText: item.term,
      translatedText: item.meaningVi,
      phonetic: item.ipa || '',
      partOfSpeech: item.pos || '',
      definitionEn: '',
      examples: [{ en: sentence.text, vi: sentence.translationVi }],
      synonyms: [],
    };
    try {
      await vocabularyService.add(user.id, translation);
      setAdded((prev) => ({ ...prev, [key]: 'added' }));
      showToast(`Đã thêm “${item.term}” vào sổ từ vựng của bạn`);
    } catch {
      setAdded((prev) => ({ ...prev, [key]: 'idle' }));
      showToast('Chưa thêm được thẻ. Bạn thử lại nhé.');
    }
  }, [sentence, showToast, user?.id]);

  /* ---------- actions used by buttons and keys ---------- */
  const toggleMic = useCallback(() => {
    const s = sessionRef.current;
    const p = s.state.phase;
    if (p === 'connecting' || p === 'listening') { s.stop(); return; }
    if (p === 'scoring') return;
    stopPlayback();
    setSelWord(null);
    void s.start();
  }, [stopPlayback]);

  const goNext = useCallback(() => goTo(live.current.index + 1), [goTo]);
  const goPrev = useCallback(() => goTo(live.current.index - 1), [goTo]);

  const cycleRep = () => {
    const next = REPS[(REPS.indexOf(rep) + 1) % REPS.length];
    setRep(next);
    showToast(`Tự lặp ${next}×`);
  };
  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    showToast(`Tốc độ ${next}x`);
  };
  const toggleLoop = () => setLoopOne((v) => { showToast(v ? 'Đã tắt lặp câu' : 'Lặp câu này'); return !v; });
  const toggleMask = () => setMask((v) => { showToast(v ? 'Đã hiện chữ' : 'Đã che chữ'); return !v; });

  const extendEnd = () => {
    const s = sentences[index];
    const nextExt = clampExtend(extend[s.id] || 0);
    const merged = { ...extend, [s.id]: nextExt };
    setExtend(merged);
    live.current.extend = merged;
    showToast(`Đã nới thêm 0,3 giây ở cuối câu (tổng +${nextExt.toFixed(1).replace('.', ',')} giây)`);
    playModelFor(index);
  };

  const playWord = (i: number) => {
    const tm = timings[i];
    if (!tm) return;
    playModelFor(index, { loops: 1, range: { a: Math.max(0, tm.start - 0.05), b: tm.end + 0.1 } });
  };

  /* ---------- exit / reset with confirmation only when something would be lost ---------- */
  const recording = phase === 'connecting' || phase === 'listening' || phase === 'scoring';
  const [confirm, setConfirm] = useState<{ kind: 'exit' | 'reset'; open: boolean }>({ kind: 'exit', open: false });
  const requestExit = () => { if (recording) setConfirm({ kind: 'exit', open: true }); else onExit(); };
  const requestReset = () => setConfirm({ kind: 'reset', open: true });

  const kb = useRef({ togglePlay, toggleMic, goNext, goPrev, cycleRep, cycleSpeed, toggleLoop, toggleMask, mode, gridOpen: false });
  const [gridOpen, setGridOpen] = useState(false);
  kb.current = { togglePlay, toggleMic, goNext, goPrev, cycleRep, cycleSpeed, toggleLoop, toggleMask, mode, gridOpen };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = kb.current;
      if (e.ctrlKey || e.metaKey || e.altKey || k.gridOpen) return;
      // A dialog (notes, settings menu...) owns the keyboard while it is open.
      // (the app's own closed navigation drawer is aria-hidden and does not count)
      const owner = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="menu"]'))
        .some((n) => !n.closest('[aria-hidden="true"]'));
      if (owner) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const onControl = Boolean(el?.closest?.('button,a,[role=slider],[role=button],[role=switch],[role=menuitem],[role=radio]'));
      const action = routeKey(k.mode, { key: e.key, onControl });
      if (!action) return;
      switch (action.type) {
        case 'toggle-play': e.preventDefault(); k.togglePlay(); break;
        case 'mic': k.toggleMic(); break;
        case 'cycle-rep': k.cycleRep(); break;
        case 'cycle-speed': k.cycleSpeed(); break;
        case 'loop': k.toggleLoop(); break;
        case 'mask': k.toggleMask(); break;
        case 'next': k.goNext(); break;
        case 'prev': k.goPrev(); break;
        case 'answer': quizRef.current?.choose(action.n); break;
        case 'hint': quizRef.current?.hint(); break;
        default: break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------- derived view data ---------- */
  const passedCount = useMemo(() => sentences.filter((s) => passed.has(s.id)).length, [sentences, passed]);
  const totalTime = useMemo(() => {
    const last = sentences[sentences.length - 1];
    return Math.max(1, (last?.endTime ?? (last?.startTime ?? 0) + 4));
  }, [sentences]);
  const ticks = useMemo(() => (shared ? sentences.slice(1).map((s) => s.startTime / totalTime) : []), [shared, sentences, totalTime]);
  const range = sentence ? getRange(index, extend) : { a: 0, b: null };
  const timelineStart = shared ? 0 : range.a;
  const timelineTotal = shared ? totalTime : Math.max(1, (range.b ?? range.a + 4) - range.a);
  const bestScore = sentence && typeof scores[sentence.id] === 'number' ? scores[sentence.id] : null;
  const translationOn = settings.tr && !(settings.hideUntilPass && !continuous && !passed.has(sentence?.id ?? ''));
  const modelPlaying = playKind === 'model';
  const watchPlaying = playKind === 'watch';
  const hasScore = !continuous;

  const modeOptions = PRIMARY_MODES.map((id) => ({
    value: id,
    label: <><ModeIcon mode={id} className="size-4" /><span>{MODES[id].name}</span></>,
  }));

  const toggleSfx = () => {
    const next = !sfx;
    setSfx(next);
    soundFX.setEnabled(next);
  };

  /* ---------- "Luyện thêm" ---------- */
  const [moreOpen, setMoreOpen] = useState(false);
  const pickMode = (m: LessonMode) => { setMoreOpen(false); if (m !== mode) onModeChange(m); };
  const moreTrigger = (
    <button
      type="button" className="sh-btn lu-morebtn" aria-haspopup="menu" aria-expanded={moreOpen} aria-pressed={secondary}
      data-testid="more-modes-btn" onClick={phone ? () => setMoreOpen(true) : undefined}
    >
      {secondary ? <ModeIcon mode={mode} className="size-4" /> : <Layers className="size-4" />}
      <span>{secondary ? meta.name : 'Luyện thêm'}</span>
      <ChevronDown className="size-4 lu-chev" />
    </button>
  );
  const moreList = <MoreList mode={mode} counts={modeCounts} total={total} onPick={pickMode} />;
  const moreHeader = (
    <div className="lu-mp-h">
      <div><b>Luyện thêm</b><small>Cùng một bài, thêm 5 cách luyện khác</small></div>
    </div>
  );
  const moreMenu = phone ? (
    <>
      {moreTrigger}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="lu-moresheet">
          <SheetTitle className="lu-mp-title">Luyện thêm</SheetTitle>
          <SheetDescription className="lu-mp-desc">Cùng một bài, thêm 5 cách luyện khác</SheetDescription>
          {moreList}
        </SheetContent>
      </Sheet>
    </>
  ) : (
    <Popover open={moreOpen} onOpenChange={setMoreOpen}>
      <PopoverTrigger asChild>{moreTrigger}</PopoverTrigger>
      <PopoverContent className="sh-popcard lu-morepop" align="end" sideOffset={8}>
        {moreHeader}
        {moreList}
      </PopoverContent>
    </Popover>
  );

  if (!sentence) {
    return createPortal(
      <div className="sh-root fixed inset-0 z-[400] grid place-items-center p-6 text-center">
        <div className="sh-card" style={{ padding: 32, maxWidth: 420 }}>
          <h2 style={{ fontWeight: 700, fontSize: 18 }}>Bộ đề này chưa có câu nào</h2>
          <p style={{ marginTop: 8, color: 'rgb(var(--color-text-secondary))' }}>Bạn quay lại thư viện và chọn bộ đề khác nhé.</p>
          <button type="button" className="sh-btn sh-primary" style={{ marginTop: 16 }} onClick={onExit}>Về thư viện</button>
        </div>
      </div>,
      document.body,
    );
  }

  const headerLabel = `Câu ${index + 1}/${total}`;
  const quizCommon = {
    headerLabel,
    onListen: togglePlay,
    onNextSentence: goNext,
    hasNextSentence: index < total - 1,
    isCompletedAlready: passed.has(sentence.id),
    onAttempt: (ok: boolean) => recordAttempt(sentence.id, ok),
  };

  const subtitle = (
    <Subtitle
      words={words}
      translation={sentence.translationVi}
      activeWord={activeWord}
      playing={modelPlaying || watchPlaying}
      subMode={mode === 'watch' ? subMode : mode === 'listen_full' ? 'en' : settings.sub && mode === 'shadowing' ? (settings.tr ? 'both' : 'en') : 'off'}
      hidden={mode === 'dictation'}
      masked={mode === 'listen_full' && mask}
    />
  );

  const speedChips = (list: number[]) => (
    <div className="sh-grp" role="group" aria-label="Tốc độ">
      {list.map((x) => (
        <button key={x} type="button" className="sh-chip sh-sm sh-num" aria-pressed={x === speed} onClick={() => setSpeed(x)}>{x}x</button>
      ))}
    </div>
  );

  const switchBtn = (on: boolean, onClick: () => void, icon: React.ReactNode, text: string, testId?: string) => (
    <button type="button" className="sh-tgl" role="switch" aria-checked={on} onClick={onClick} data-testid={testId}>
      {icon}{text}<span className={`sh-switch ${on ? 'sh-on' : ''}`} />
    </button>
  );

  const settingsPop = (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="sh-icon-btn" aria-label="Cài đặt" data-testid="settings-btn"><SlidersHorizontal className="size-5" /></button>
      </PopoverTrigger>
      <PopoverContent className="sh-popcard sh-poplist" align="end">
        {([
          ['auto', 'Tự chuyển câu khi đạt'],
          ['sub', 'Phụ đề trên video'],
          ['hideUntilPass', 'Ẩn bản dịch khi chưa đạt'],
        ] as const).map(([key, text]) => (
          <button
            key={key}
            type="button"
            className="sh-row"
            role="menuitemcheckbox"
            aria-checked={settings[key]}
            onClick={() => updateSettings({ [key]: !settings[key] } as Partial<LessonSettings>)}
          >
            {text}<span className={`sh-switch ${settings[key] ? 'sh-on' : ''}`} />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );

  const controls = strip ? null : (
    <div className="sh-ctrls" id="tour-lp-controls">
      {mode === 'watch' ? (
        <Seg
          label="Phụ đề"
          value={subMode}
          onChange={setSubMode}
          options={[
            { value: 'both', label: 'Song ngữ' }, { value: 'en', label: 'English' },
            { value: 'vi', label: 'Tiếng Việt' }, { value: 'off', label: 'Tắt' },
          ]}
        />
      ) : mode === 'shadowing' ? (
        <Seg label="Phạm vi nghe" value={scope} onChange={setScope} options={[{ value: 'one', label: 'Từng câu' }, { value: 'all', label: 'Cả bài' }]} />
      ) : null}
      {speedChips(SPEEDS)}
      {mode === 'listen_full' && (
        <button type="button" className="sh-chip" aria-pressed={loopOne} onClick={toggleLoop} data-testid="loop-btn"><Repeat className="size-4" />Lặp câu này</button>
      )}
      {(mode === 'shadowing' || mode === 'dictation') && (
        <div className="sh-grp" role="group" aria-label="Tự lặp">
          <span className="sh-lbl" title="Tự lặp"><Repeat className="size-4" />Lặp</span>
          {REPS.map((x) => (
            <button key={x} type="button" className="sh-chip sh-sm sh-num" aria-pressed={x === rep} onClick={() => setRep(x)}>{x}×</button>
          ))}
        </div>
      )}
      <span className="sh-sp" />
      {mode === 'listen_full' && (
        <>
          {switchBtn(mask, toggleMask, <EyeOff className="size-4" />, 'Che chữ', 'mask-switch')}
          {switchBtn(autoScroll, () => setAutoScroll((v) => !v), <ArrowDown className="size-4" />, 'Tự cuộn')}
        </>
      )}
      {(mode === 'shadowing' || mode === 'dictation') && switchBtn(settings.tr, () => updateSettings({ tr: !settings.tr }), <Languages className="size-4" />, 'Dịch')}
      {(mode === 'shadowing' || mode === 'dictation') && settingsPop}
    </div>
  );

  const watchCard = (
    <article className="sh-card sh-scard" data-testid="watch-card">
      <div className="sh-scard-h">
        <span className="sh-eyebrow">{watchPlaying ? 'Đang phát' : headerLabel}</span>
        {mode === 'listen_full' && <span className="lu-modetag"><ModeIcon mode={mode} className="size-3.5" />{meta.name}</span>}
        {mode === 'watch' && <span className="lu-modetag"><ModeIcon mode={mode} className="size-3.5" />{meta.name}</span>}
        <span className="sh-sp" />
        <span className="sh-tag sh-num">{fmt(sentence.startTime)}</span>
      </div>
      <div className={`sh-stext ${mode === 'listen_full' && mask ? 'lu-masked-txt' : ''}`} style={{ minHeight: 0 }}>
        {words.map((w, i) => (
          <React.Fragment key={i}>
            {i > 0 && ' '}
            <span className={`sh-w ${watchPlaying && i === activeWord ? 'sh-cur' : watchPlaying && i < activeWord ? 'sh-said' : ''}`}>{w}</span>
          </React.Fragment>
        ))}
      </div>
      {mode === 'watch' && subMode !== 'en' && <p className="sh-svi">{sentence.translationVi}</p>}
      {mode === 'listen_full' && <p className="lu-instr lu-instr-after"><HelpCircle className="size-4 shrink-0" />Chữ chạy theo giọng đọc. Bật “Che chữ” để nghe trước, rồi mở chữ ra kiểm tra.</p>}
    </article>
  );

  let card: React.ReactNode;
  switch (mode) {
    case 'shadowing':
      card = (
        <ShadowCard
          index={index} total={total} words={words} translation={sentence.translationVi} translationOn={translationOn}
          bestScore={bestScore} vocab={vocabItems} vocabMatch={vocabMatch} modelPlaying={modelPlaying} activeWord={activeWord}
          repInfo={repInfo} state={session.state} getLevel={session.getLevel} hasAttempt={session.hasAttempt}
          attemptPlaying={session.attemptPlaying} selWord={selWord} onSelectWord={setSelWord} extendTotal={extend[sentence.id] || 0}
          onExtend={extendEnd} hasNext={index < total - 1} onListen={togglePlay} onMic={toggleMic} onNext={goNext}
          onPlayAttempt={session.playAttempt} onWordModel={playWord}
        />
      );
      break;
    case 'dictation':
      card = (
        <DictationFillBlankMode
          key={sentence.id} sentence={sentence} onComplete={onComplete} onReset={onReset} onOpenNotes={onOpenNotes}
          isCompletedAlready={passed.has(sentence.id)} activeWordIndex={activeWord} isPlaying={modelPlaying}
          onJumpToWord={(time) => stageRef.current?.seek(time)} onNextSentence={goNext} hasNextSentence={index < total - 1}
          onListen={togglePlay} translationOn={translationOn} headerLabel={headerLabel}
          repLabel={repInfo ? `Lặp ${repInfo.k}/${repInfo.n}` : null}
        />
      );
      break;
    case 'mean_select':
      card = <MeaningSelectMode key={sentence.id} ref={quizRef} sentence={sentence} pool={sentences} onComplete={onComplete} onReset={onReset} {...quizCommon} />;
      break;
    case 'word_select':
      card = <WordSelectMode key={sentence.id} ref={quizRef} sentence={sentence} onComplete={onComplete} onReset={onReset} {...quizCommon} />;
      break;
    case 'listen_check':
      card = <ListenCheckMode key={sentence.id} sentence={sentence} onComplete={onComplete} {...quizCommon} />;
      break;
    case 'transcribe':
      card = <ListenTranscribeMode key={sentence.id} sentence={sentence} onComplete={onComplete} onReset={onReset} {...quizCommon} />;
      break;
    default:
      card = watchCard;
  }

  const stats = hasScore && (
    <div className="sh-stats">
      <div className="sh-stat sh-pc sh-num" title="Số câu đã đạt"><span data-testid="passed-count">{passedCount}</span><small>/ {total} {meta.quiz ? 'đúng' : 'câu'}</small></div>
      {mode === 'shadowing' && (
        <div className="sh-stat sh-xp sh-num" data-testid="xp-chip" key={xpPop ? xpPop.id : 'xp'}>
          <span className={xpPop ? 'sh-bump' : ''}>+{xp}</span><small>XP</small>
          {xpPop && <span className="sh-xp-pop sh-num" data-testid="xp-pop">+{xpPop.n}</span>}
        </div>
      )}
      <button type="button" className="sh-icon-btn sh-stat sh-sfx" aria-pressed={sfx} aria-label="Hiệu ứng âm thanh" onClick={toggleSfx} style={{ width: 36, padding: 0, justifyContent: 'center' }}>
        {sfx ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
      </button>
    </div>
  );

  const canReset = !continuous;
  const actionsMenu = (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="sh-icon-btn" aria-label="Thêm tuỳ chọn" data-testid="more-btn"><MoreHorizontal className="size-5" /></button>
      </PopoverTrigger>
      <PopoverContent className="sh-popcard sh-poplist" align="end">
        <button type="button" className="sh-row" data-testid="notes-btn" onClick={() => onOpenNotes()}>Ghi chú từ vựng<BookMarked className="size-4" /></button>
        <button type="button" className="sh-row" data-testid="tour-btn" onClick={() => onShowGuide?.()}>Hướng dẫn sử dụng<HelpCircle className="size-4" /></button>
        {canReset && (
          <>
            <div className="sh-sep" />
            <button type="button" className="sh-row sh-danger" data-testid="reset-btn" onClick={requestReset}>Làm lại chế độ này<RotateCcw className="size-4" /></button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );

  const modebar = (
    <Seg
      id={phone ? 'tour-lp-modes-m' : 'tour-lp-modes'} className="sh-modebar lu-modebar" label="Chế độ học"
      value={secondary ? null : (mode as 'shadowing' | 'dictation' | 'watch')}
      onChange={(m) => onModeChange(m)} options={modeOptions}
    />
  );

  const content = (
    <div className={`sh-root sh-app ${strip ? 'lu-quizmode' : ''}`} data-testid="shadow-lesson" data-mode={mode}>
      <header className="sh-top">
        <div className="sh-top-in">
          <button type="button" className="sh-back" onClick={requestExit} aria-label="Thoát về thư viện" data-testid="exit-btn">
            <ArrowLeft className="size-5 sh-ico" /><span>Thoát</span>
          </button>
          <div className="sh-ttl">
            <span className="sh-eyebrow">{setData.part} · {setData.categoryName || meta.name}</span>
            <h1>{setData.title}</h1>
          </div>
          {!phone && <div className="lu-modeslot">{modebar}{moreMenu}</div>}
          {stats}
          {actionsMenu}
        </div>
        {phone && (
          <div className="sh-top-in lu-mrow">
            <div className="lu-modeslot">{modebar}{moreMenu}</div>
          </div>
        )}
      </header>

      <main className="sh-grid">
        <section className="sh-col">
          <div id="tour-lp-player">
            <MediaStage
              ref={stageRef}
              audioUrl={audioUrl}
              videoFileUrl={videoFileUrl}
              youtubeId={youtubeId}
              imageUrl={sentence.imageUrl || undefined}
              badge={`${setData.part} · ${setData.categoryName || setData.title}`}
              rate={speed}
              timelineStart={timelineStart}
              timelineTotal={timelineTotal}
              ticks={ticks}
              onTime={handleTime}
              onNaturalEnd={stopPlayback}
              onSeekFraction={(f) => {
                if (!shared) return;
                const time = f * totalTime;
                let at = 0;
                sentences.forEach((s, i) => { if (s.startTime <= time) at = i; });
                if (at === index) { stopPlayback(); stageRef.current?.seek(sentence.startTime); return; }
                goTo(at);
              }}
              onTogglePlay={togglePlay}
              onMediaError={() => { stopPlayback(); showToast('Không phát được âm thanh. Bạn thử lại nhé.'); }}
              subtitle={subtitle}
              compact={strip}
              waveSeed={index}
              stripExtra={strip ? speedChips([0.75, 1]) : undefined}
            />
          </div>
          {controls}
          <div id="tour-lp-interaction" key={mode} className="lu-flip">{card}</div>
          <VocabCard state={currentVocab} locked={vocabLocked} added={added} onAdd={handleAdd} />
        </section>

        <aside id="tour-lp-list" className="sh-card sh-aside" aria-label="Danh sách câu">
          <div className="sh-lh">
            <div className="sh-lh-top">
              <h2>{mode === 'watch' ? 'Bản ghi lời' : mode === 'listen_full' ? 'Văn bản bài nghe' : 'Danh sách câu'}</h2>
              <span className="sh-tag sh-ok sh-num" data-testid="list-pass">
                {continuous ? fmt(totalTime) : `${meta.quiz ? 'Đúng' : 'Đạt'} ${passedCount}/${total}`}
              </span>
            </div>
            <div className="sh-prog"><i style={{ width: `${(continuous ? index / Math.max(1, total) : passedCount / Math.max(1, total)) * 100}%` }} /></div>
            <GroupFilter groups={groups} part={setData.part} value={group} onChange={setGroup} />
          </div>
          <SentenceList
            sentences={sentences} index={index} mode={mode} passed={passed} scores={scores} revealId={revealId} onGo={goTo}
            visible={visible} groups={groups} part={setData.part} wrong={wrongSet} masked={mode === 'listen_full' && mask} autoScroll={autoScroll}
          />
        </aside>
      </main>

      <footer className="sh-bar">
        <div className="sh-bar-in">
          <div className="sh-keys" data-testid="shortcut-bar">
            {modeKeys(mode).map(([key, text]) => <span key={key}><Kbd>{key}</Kbd>{text}</span>)}
          </div>
          <div id="tour-lp-nav" className="sh-nav">
            <button type="button" className="sh-btn" onClick={goPrev} disabled={index === 0} aria-label="Câu trước" style={{ opacity: index === 0 ? 0.4 : 1 }}>
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" className="sh-count sh-num" onClick={() => setGridOpen(true)} aria-haspopup="dialog" data-testid="count-btn">
              <b>{index + 1}</b><span>/ {total}</span><LayoutGrid className="size-4" />
            </button>
            <button type="button" className="sh-btn" onClick={goNext} disabled={index >= total - 1} aria-label="Câu tiếp" style={{ opacity: index >= total - 1 ? 0.4 : 1 }}>
              <ChevronRight className="size-5" />
            </button>
          </div>
        </div>
      </footer>
      {toast && <div className="sh-toast" role="status" key={toast.id}>{toast.text}</div>}
    </div>
  );

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[90] overflow-y-auto bg-canvas" data-testid="lesson-overlay">{content}</div>,
        document.body,
      )}
      <GridSheet
        open={gridOpen}
        onOpenChange={setGridOpen}
        phone={phone}
        sentences={sentences}
        index={index}
        passed={passed}
        scores={scores}
        mode={mode}
        onGo={goTo}
        groups={groups}
        part={setData.part}
      />
      <ConfirmDialog
        open={confirm.open}
        onOpenChange={(open) => setConfirm((c) => ({ ...c, open }))}
        title={confirm.kind === 'exit' ? 'Thoát khi đang ghi âm?' : 'Làm lại chế độ này?'}
        body={confirm.kind === 'exit'
          ? 'Lượt nói hiện tại sẽ không được chấm nếu bạn thoát bây giờ.'
          : `Tiến độ ${meta.name} của bộ bài này sẽ được xoá để bạn làm lại từ đầu. Các chế độ khác không bị ảnh hưởng.`}
        confirmLabel={confirm.kind === 'exit' ? 'Thoát' : 'Xoá và làm lại'}
        danger={confirm.kind === 'reset'}
        onConfirm={() => { if (confirm.kind === 'exit') { sessionRef.current.cancel(); onExit(); } else onResetProgress(); }}
      />
      {guideSlot}
    </>
  );
};

export const ShadowLessonSkeleton: React.FC = () => (
  createPortal(
    <div className="fixed inset-0 z-[90] overflow-y-auto bg-canvas">
      <div className="sh-root sh-app">
        <header className="sh-top"><div className="sh-top-in"><BoneyardSkeleton name="shadow-top" height={40} width={320} className="rounded-xl" /></div></header>
        <main className="sh-grid">
          <section className="sh-col">
            <BoneyardSkeleton name="shadow-video" height={300} className="rounded-[20px]" />
            <BoneyardSkeleton name="shadow-controls" height={40} className="rounded-xl" />
            <BoneyardSkeleton name="shadow-card" height={300} className="rounded-[20px]" />
          </section>
          <BoneyardSkeleton name="shadow-list" height={480} className="rounded-[20px]" />
        </main>
      </div>
    </div>,
    document.body,
  )
);
