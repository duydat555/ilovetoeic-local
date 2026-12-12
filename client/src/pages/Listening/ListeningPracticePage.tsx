import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { listeningService } from '../../services/listening';
import { ListeningNotesModal } from '../../components/listening/ListeningNotesModal';
import { ShadowLesson, ShadowLessonSkeleton } from '../../components/listening/shadowing/ShadowLesson';
import {
  MODES, modeDoneCount, parseMode, positionPayload, resolveStartIndex, shouldGoBack, shouldSavePosition,
  type LessonMode,
} from '../../components/listening/shadowing/lessonModes';
import { CoachMarks } from '../../components/onboarding';
import type { ListeningSentence, ListeningSet, UserListeningProgress } from '../../types';

const POSITION_DEBOUNCE_MS = 800;

const COACH_STEPS = [
  {
    target: '#tour-lp-modes, #tour-lp-modes-m',
    title: 'Chọn cách luyện',
    body: 'Shadowing: nghe rồi đọc theo và nhận điểm phát âm ngay. Nghe chép: điền từ còn thiếu. Chỉ xem: nghe liền mạch có phụ đề. Nút Luyện thêm có thêm 5 cách khác.',
  },
  {
    target: '#tour-lp-interaction',
    title: 'Câu đang luyện',
    body: 'Bấm Nghe hoặc phím Space để nghe câu. Ở Shadowing, bấm micro (phím R) và đọc theo; từ đọc chưa đúng sẽ đỏ lên.',
  },
  {
    target: '#tour-lp-list, #tour-lp-nav',
    title: 'Danh sách câu',
    body: 'Xem tiến độ cả bài và bấm một câu để nhảy tới đó. Trên điện thoại, bấm số câu ở thanh dưới để mở bảng chọn câu.',
  },
];

/** Path of the history entry before the lesson (Navigation API), '' when there is none, null when unknown. */
const previousEntryPath = (): string | null => {
  try {
    const nav = (window as unknown as { navigation?: { currentEntry?: { index: number }; entries: () => { url?: string }[] } }).navigation;
    if (!nav?.entries || !nav.currentEntry) return null;
    const entry = nav.entries()[nav.currentEntry.index - 1];
    if (!entry?.url) return '';
    const url = new URL(entry.url);
    return url.pathname + url.search;
  } catch {
    return null;
  }
};

export const ListeningPracticePage: React.FC = () => {
  const { setId } = useParams<{ setId: string }>();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: LessonMode = parseMode(searchParams.get('mode'));
  const progressMode = MODES[mode].progressMode;
  const { t } = useLanguage();

  const [setData, setSetData] = useState<ListeningSet | null>(null);
  const [sentences, setSentences] = useState<ListeningSentence[]>([]);
  const [userProgressMap, setUserProgressMap] = useState<Record<string, UserListeningProgress>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);

  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [notesPrefillWord, setNotesPrefillWord] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const sentenceParam = useRef(searchParams.get('sentence'));

  // 1. Fetch the set; resume at ?sentence=<n> (0-based) or the saved position of the current mode.
  useEffect(() => {
    if (!setId) return undefined;
    let active = true;
    setIsLoading(true);
    setLoadError('');
    void listeningService
      .getSetDetail(setId)
      .then((res) => {
        if (!active) return;
        setSetData(res.set);
        setSentences(res.sentences);
        setUserProgressMap(res.progress || {});
        const saved = res.progress?.[MODES[modeRef.current].progressMode]?.currentSentenceIndex;
        setCurrentSentenceIndex(resolveStartIndex(res.sentences.length, sentenceParam.current, saved));
        prevIndex.current = null;
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message || 'Không thể tải bộ đề.');
        setIsLoading(false);
      });
    return () => { active = false; };
  }, [setId]);

  const total = sentences.length;
  const index = Math.min(currentSentenceIndex, Math.max(0, total - 1));
  const currentSentence = sentences[index];

  // 2. Save the position (debounced) when the learner moves to another sentence: never a score or a completion.
  const prevIndex = useRef<number | null>(null);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  const flushPosition = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    p.send();
  }, []);
  useEffect(() => {
    if (isLoading || !setId || total === 0) return;
    if (prevIndex.current === null) { prevIndex.current = index; return; }
    if (prevIndex.current === index) return;
    const last = prevIndex.current;
    prevIndex.current = index;
    if (!shouldSavePosition(modeRef.current, index, last)) return;
    if (pending.current) clearTimeout(pending.current.timer);
    const payload = positionPayload(setId, modeRef.current, index);
    const send = () => { void listeningService.saveProgress(payload); };
    pending.current = { timer: setTimeout(flushPosition, POSITION_DEBOUNCE_MS), send };
  }, [index, isLoading, setId, total, flushPosition]);
  useEffect(() => flushPosition, [flushPosition]);

  const currentModeProgress = userProgressMap[progressMode];
  const completedSentenceIds = useMemo(
    () => new Set(currentModeProgress?.completedSentences || []),
    [currentModeProgress],
  );
  const totalSentences = sentences.length;

  const handleSentenceComplete = useCallback(
    async (score: number, hintCount: number) => {
      if (!setId || !currentSentence) return;
      setUserProgressMap((prev) => {
        const existing = prev[progressMode] || {
          currentSentenceIndex: index, completedSentences: [], sentenceScores: {}, completionRate: 0, totalScore: 0, totalHintsUsed: 0,
        };
        const nextCompleted = new Set(existing.completedSentences);
        nextCompleted.add(currentSentence.id);
        const nextScores = {
          ...existing.sentenceScores,
          [currentSentence.id]: { score, hints: hintCount, completedAt: new Date().toISOString() },
        };
        const rate = Math.min(100, Math.round((nextCompleted.size / Math.max(1, totalSentences)) * 100));
        // Same rule as the server: finishing a sentence again replaces its old score instead of adding to it.
        const replaced = existing.sentenceScores[currentSentence.id];
        return {
          ...prev,
          [progressMode]: {
            ...existing,
            currentSentenceIndex: index,
            completedSentences: Array.from(nextCompleted),
            sentenceScores: nextScores,
            completionRate: rate,
            totalScore: Math.max(0, existing.totalScore - (replaced?.score || 0)) + score,
            totalHintsUsed: Math.max(0, existing.totalHintsUsed - (replaced?.hints || 0)) + hintCount,
          },
        };
      });
      await listeningService.saveProgress({
        setId, mode: progressMode, sentenceId: currentSentence.id, sentenceIndex: index, completed: true, score, hintCount,
      });
    },
    [progressMode, currentSentence, index, setId, totalSentences],
  );

  const handleSentenceReset = useCallback(
    async (sentenceId: string) => {
      if (!setId || !currentSentence) return;
      setUserProgressMap((prev) => {
        const existing = prev[progressMode];
        if (!existing) return prev;
        const nextCompleted = new Set(existing.completedSentences || []);
        nextCompleted.delete(sentenceId);
        const nextScores = { ...existing.sentenceScores };
        const removed = nextScores[sentenceId];
        delete nextScores[sentenceId];
        return {
          ...prev,
          [progressMode]: {
            ...existing,
            completedSentences: Array.from(nextCompleted),
            sentenceScores: nextScores,
            completionRate: Math.min(100, Math.round((nextCompleted.size / Math.max(1, totalSentences)) * 100)),
            totalScore: Math.max(0, (existing.totalScore || 0) - (removed?.score || 0)),
            totalHintsUsed: Math.max(0, (existing.totalHintsUsed || 0) - (removed?.hints || 0)),
          },
        };
      });
      // `reset: true` is what removes the sentence; without it completed:false + score:0 only saves the position.
      await listeningService.saveProgress({
        setId, mode: progressMode, sentenceId, sentenceIndex: index, completed: false, score: 0, hintCount: 0, reset: true,
      });
    },
    [progressMode, currentSentence, index, setId, totalSentences],
  );

  const handleSwitchMode = useCallback((next: LessonMode) => {
    flushPosition();
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.set('mode', next);
      params.delete('sentence');
      return params;
    }, { replace: true });
  }, [flushPosition, setSearchParams]);

  const handleResetProgress = useCallback(async () => {
    if (!setId) return;
    await listeningService.resetProgress(setId, progressMode);
    setUserProgressMap((prev) => {
      const next = { ...prev };
      delete next[progressMode];
      return next;
    });
    setCurrentSentenceIndex(0);
  }, [progressMode, setId]);

  const handleExit = useCallback(() => {
    flushPosition();
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (shouldGoBack(previousEntryPath(), idx, navType)) navigate(-1);
    else navigate('/listening');
  }, [flushPosition, navType, navigate]);

  const continuous = Boolean(MODES[mode].continuous);
  const shellPassed = useMemo(
    () => (continuous ? new Set<string>() : completedSentenceIds),
    [continuous, completedSentenceIds],
  );
  const shellScores = useMemo(() => {
    const out: Record<string, number> = {};
    if (mode !== 'shadowing') return out;
    Object.entries(currentModeProgress?.sentenceScores || {}).forEach(([id, value]) => {
      if (value && typeof value.score === 'number') out[id] = value.score;
    });
    return out;
  }, [mode, currentModeProgress]);

  const modeCounts = useMemo(() => {
    const out: Partial<Record<LessonMode, number | null>> = {};
    (Object.keys(MODES) as LessonMode[]).forEach((m) => { out[m] = MODES[m].continuous ? null : modeDoneCount(userProgressMap, m); });
    return out;
  }, [userProgressMap]);

  const handleShadowResult = useCallback(
    async (sent: ListeningSentence, idx: number, score: number): Promise<number> => {
      if (!setId) return 0;
      const pass = score >= 70;
      setUserProgressMap((prev) => {
        const existing = prev.shadowing || {
          currentSentenceIndex: idx, completedSentences: [], sentenceScores: {}, completionRate: 0, totalScore: 0, totalHintsUsed: 0,
        };
        const best = Math.max(score, existing.sentenceScores[sent.id]?.score ?? 0);
        const nextCompleted = new Set(existing.completedSentences);
        if (best >= 70) nextCompleted.add(sent.id);
        const nextScores = { ...existing.sentenceScores, [sent.id]: { score: best, hints: 0, completedAt: new Date().toISOString() } };
        return {
          ...prev,
          shadowing: {
            ...existing,
            currentSentenceIndex: idx,
            completedSentences: Array.from(nextCompleted),
            sentenceScores: nextScores,
            completionRate: Math.min(100, Math.round((nextCompleted.size / Math.max(1, totalSentences)) * 100)),
            totalScore: Object.values(nextScores).reduce((sum, v) => sum + (v.score || 0), 0),
          },
        };
      });
      const res = await listeningService.saveProgress({
        setId, mode: 'shadowing', sentenceId: sent.id, sentenceIndex: idx, completed: pass, score, hintCount: 0,
      });
      return res?.xp ?? 0;
    },
    [setId, totalSentences],
  );

  if (isLoading) return <ShadowLessonSkeleton />;

  if (loadError || !setData) {
    return (
      <div className="mx-auto w-full max-w-lg rounded-3xl border border-line bg-surface p-8 text-center text-content">
        <h2 className="text-lg font-black text-negative">{t('listening.errorLoad')}</h2>
        <p className="mt-2 text-xs leading-relaxed text-content-muted">{loadError}</p>
        <button type="button" onClick={() => navigate('/listening')} className="btn-primary mx-auto mt-5 text-xs">
          {t('listening.backToSets')}
        </button>
      </div>
    );
  }

  return (
    <>
      <ShadowLesson
        setData={setData}
        sentences={sentences}
        mode={mode}
        index={index}
        onIndexChange={setCurrentSentenceIndex}
        onModeChange={handleSwitchMode}
        onExit={handleExit}
        passed={shellPassed}
        scores={shellScores}
        modeCounts={modeCounts}
        onComplete={handleSentenceComplete}
        onReset={handleSentenceReset}
        onShadowResult={handleShadowResult}
        onOpenNotes={(word) => { setNotesPrefillWord(word || ''); setNotesModalOpen(true); }}
        onResetProgress={handleResetProgress}
        onShowGuide={() => setGuideOpen(true)}
        guideSlot={(
          <CoachMarks storageKey="listening-lesson" steps={COACH_STEPS} forceOpen={guideOpen} onClose={() => setGuideOpen(false)} />
        )}
      />
      <ListeningNotesModal
        isOpen={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        setId={setData.id}
        setTitle={setData.title}
        currentSentenceId={currentSentence?.id}
        prefillWord={notesPrefillWord}
      />
    </>
  );
};
export default ListeningPracticePage;
