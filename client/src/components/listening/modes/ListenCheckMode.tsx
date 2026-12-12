import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, Check, Eye, Volume2 } from 'lucide-react';
import type { ListeningSentence } from '../../../types';
import { soundFX } from '../../../utils/soundEffects';
import { Kbd } from '../shadowing/parts';
import { ModeHead, NextButton } from './QuizParts';

export interface ListenCheckModeProps {
  sentence: ListeningSentence;
  onComplete: (score: number, hintCount: number) => void;
  isCompletedAlready?: boolean;
  onNextSentence?: () => void;
  hasNextSentence?: boolean;
  headerLabel?: string;
  onListen?: () => void;
  onAttempt?: (correct: boolean) => void;
}

/** Nghe check: the learner types every word of the sentence; opened words cost points (rules unchanged). */
export const ListenCheckMode: React.FC<ListenCheckModeProps> = ({
  sentence, onComplete, isCompletedAlready = false, onNextSentence, hasNextSentence = false, headerLabel, onListen, onAttempt,
}) => {
  const { wordTokens, trailing } = useMemo(() => {
    const raw = sentence.text.trim();
    const punct = raw.match(/[.,!?;:]+$/);
    const trailing = punct ? punct[0] : '.';
    const cleaned = punct ? raw.slice(0, -punct[0].length) : raw;
    const words = cleaned.split(/\s+/).filter(Boolean);
    return {
      trailing,
      wordTokens: words.map((w, index) => ({
        index, word: w, clean: w.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, ''), approxLength: Math.max(3, w.length),
      })),
    };
  }, [sentence.text]);

  const [revealedMap, setRevealedMap] = useState<Record<number, boolean>>(() => {
    const all: Record<number, boolean> = {};
    if (isCompletedAlready) wordTokens.forEach((_, i) => { all[i] = true; });
    return all;
  });
  const [inputValues, setInputValues] = useState<Record<number, string>>({});
  const [showFull, setShowFull] = useState(isCompletedAlready);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [finished, setFinished] = useState(isCompletedAlready);

  const total = wordTokens.length;
  const typedOk = (i: number) => (inputValues[i] || '').trim().toLowerCase() === wordTokens[i].clean;
  const doneCount = useMemo(
    () => wordTokens.filter((t) => showFull || revealedMap[t.index] || (inputValues[t.index] || '').trim().toLowerCase() === t.clean).length,
    [wordTokens, showFull, revealedMap, inputValues],
  );

  const revealWord = (index: number) => {
    if (revealedMap[index] || showFull) return;
    setRevealedMap((prev) => ({ ...prev, [index]: true }));
    setHintsUsed((h) => h + 1);
  };
  const unfinished = () => wordTokens.filter((t) => !revealedMap[t.index] && !typedOk(t.index)).length;
  const toggleTranscript = () => {
    if (!showFull && !finished) setHintsUsed((h) => h + unfinished());
    setShowFull((p) => !p);
  };
  const revealAll = () => {
    if (showFull) return;
    if (!finished) setHintsUsed((h) => h + unfinished());
    setShowFull(true);
  };
  const hintNext = useCallback(() => {
    const idx = wordTokens.findIndex((t) => !revealedMap[t.index] && !typedOk(t.index));
    if (idx !== -1) revealWord(idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordTokens, revealedMap, inputValues]);

  // Every opened word costs a point (never below 3).
  const score = Math.max(3, 10 - Math.min(7, hintsUsed));
  const allDone = total > 0 && doneCount >= total;

  const finish = () => {
    if (finished || !allDone) return;
    setFinished(true);
    const good = score >= 7;
    if (good) soundFX.playCorrect(); else soundFX.playWrong();
    onAttempt?.(good);
    onComplete(score, hintsUsed);
  };

  const onType = (index: number, val: string) => {
    setInputValues((prev) => ({ ...prev, [index]: val }));
    if (val.trim().toLowerCase() === wordTokens[index]?.clean) {
      soundFX.playWordPop();
      setRevealedMap((prev) => ({ ...prev, [index]: true }));
    }
  };

  // Tab (open the whole sentence) only while no control has focus, so Tab still moves between the boxes; Ctrl+H opens the next word.
  const keyRef = useRef({ revealAll, hintNext });
  keyRef.current = { revealAll, hintNext };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const onControl = Boolean(el?.closest?.('input,textarea,select,button,a,[role=dialog],[contenteditable=true]'));
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !onControl) {
        e.preventDefault();
        keyRef.current.revealAll();
      } else if (e.ctrlKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        keyRef.current.hintNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <article className="sh-card sh-scard" data-testid="check-card">
      <ModeHead mode="listen_check" label={headerLabel} info="Nghe câu, rồi gõ từng từ vào ô. Nhấp đúp vào ô để mở từ đó." />
      <div className="lu-slots">
        {wordTokens.map((t) => {
          const shown = showFull || revealedMap[t.index] || typedOk(t.index);
          const typed = inputValues[t.index] || '';
          const width = Math.max(50, Math.min(130, t.approxLength * 12 + 24));
          return shown ? (
            <button key={t.index} type="button" className="lu-slot lu-on" style={{ minWidth: width }} onClick={() => revealWord(t.index)}>{t.word}</button>
          ) : (
            <input
              key={t.index} type="text" className="lu-slot" value={typed} style={{ width }} autoComplete="off" autoCapitalize="off" spellCheck={false}
              onChange={(e) => onType(t.index, e.target.value)} onDoubleClick={() => revealWord(t.index)}
              title="Nhấp đúp để mở từ này" aria-label={`Từ thứ ${t.index + 1}`}
            />
          );
        })}
        <span className="lu-punct">{trailing}</span>
      </div>
      {sentence.translationVi && finished && <p className="sh-svi">{sentence.translationVi}</p>}
      <div className="lu-checkbar">
        <div className="lu-meter"><div className="sh-prog"><i style={{ width: `${total ? (doneCount / total) * 100 : 0}%` }} /></div><span className="sh-num">{doneCount} / {total}</span></div>
        <div className="lu-checkbtns">
          <button type="button" className="sh-btn sh-sm" onClick={onListen}><Volume2 className="size-4" />Nghe lại</button>
          <button type="button" className="sh-btn sh-sm" onClick={toggleTranscript}><Eye className="size-4" />{showFull ? 'Ẩn cả câu' : 'Hiện cả câu'}</button>
          <span className="sh-tag sh-warn lu-score" aria-label="Điểm"><Award className="size-3.5" />{score}/10</span>
          <button type="button" className="sh-btn sh-primary" onClick={finish} disabled={finished || !allDone} data-testid="finish-btn">
            <Check className="size-4" />{finished ? 'Đã hoàn thành' : 'Hoàn thành'}
          </button>
          <NextButton onNext={onNextSentence} show={finished && hasNextSentence} />
        </div>
      </div>
      <p className="lu-note"><Kbd>Tab</Kbd> hiện cả câu <Kbd>Ctrl H</Kbd> mở từ tiếp theo</p>
    </article>
  );
};

export default ListenCheckMode;
