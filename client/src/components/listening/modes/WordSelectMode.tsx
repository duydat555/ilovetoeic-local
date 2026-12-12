import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { Lightbulb, RotateCcw, Volume2 } from 'lucide-react';
import type { ListeningSentence } from '../../../types';
import { soundFX } from '../../../utils/soundEffects';
import { Kbd } from '../shadowing/parts';
import { maskWord, pickTargetWord } from './modeLogic';
import { Feedback, ModeHead, NextButton, Reveal, type QuizHandle } from './QuizParts';

export interface WordSelectModeProps {
  sentence: ListeningSentence;
  onComplete: (score: number, hintCount: number) => void;
  onReset?: (sentenceId: string) => void;
  isCompletedAlready?: boolean;
  onNextSentence?: () => void;
  hasNextSentence?: boolean;
  headerLabel?: string;
  onListen?: () => void;
  onAttempt?: (correct: boolean) => void;
}

const COMMON_DISTRACTORS = [
  'schedule', 'contract', 'colleagues', 'procedure', 'maintenance', 'equipment', 'proposal', 'financial', 'conference', 'department',
];

const GAP = '_______';

export const WordSelectMode = forwardRef<QuizHandle, WordSelectModeProps>(({
  sentence, onComplete, onReset, isCompletedAlready = false, onNextSentence, hasNextSentence = false, headerLabel, onListen, onAttempt,
}, ref) => {
  const targetWord = useMemo(() => pickTargetWord(sentence.text, sentence.wordsToFill), [sentence.text, sentence.wordsToFill]);
  const [selected, setSelected] = useState<string | null>(isCompletedAlready ? targetWord : null);
  const [answered, setAnswered] = useState(isCompletedAlready);
  const [resetCount, setResetCount] = useState(0);
  const [out, setOut] = useState<string[]>([]);
  const [hints, setHints] = useState(0);

  const wordOptions = useMemo(() => {
    const list = [targetWord];
    (sentence.wordsToFill || []).slice(1).forEach((w) => list.push(w));
    const inSentence = new Set(sentence.text.toLowerCase().match(/[a-z0-9'-]+/g) || []);
    COMMON_DISTRACTORS.forEach((w) => {
      if (!list.includes(w) && !inSentence.has(w) && list.length < 4) list.push(w);
    });
    return Array.from(new Set(list)).sort(() => 0.5 - Math.random());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetWord, sentence.text, sentence.wordsToFill, resetCount]);

  const parts = useMemo(() => maskWord(sentence.text, targetWord).split(GAP), [sentence.text, targetWord]);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  const choose = (word: string) => {
    if (answered || out.includes(word)) return;
    setSelected(word);
    setAnswered(true);
    const ok = same(word, targetWord);
    onAttempt?.(ok);
    if (ok) {
      soundFX.playCorrect();
      onComplete(10, hints);
    } else {
      soundFX.playWrong();
    }
  };

  const wrongLeft = wordOptions.filter((w) => !same(w, targetWord) && !out.includes(w));
  const useHint = () => {
    if (answered || wrongLeft.length <= 1) return;
    setOut((prev) => [...prev, wrongLeft[0]]);
    setHints((h) => h + 1);
  };

  const reset = () => {
    setSelected(null); setAnswered(false); setOut([]); setHints(0);
    setResetCount((c) => c + 1);
    onReset?.(sentence.id);
  };

  useImperativeHandle(ref, () => ({
    choose: (n) => { const o = wordOptions[n - 1]; if (o) choose(o); },
    hint: useHint,
  }));

  const ok = selected !== null && same(selected, targetWord);
  const gap = (
    <span className={`lu-gap ${answered ? (ok ? 'lu-ok' : 'lu-bad') : ''}`} id="gap" aria-live="polite" data-testid="gap">
      {answered ? (ok ? targetWord : selected) : ' '}
    </span>
  );

  return (
    <article className="sh-card sh-scard" data-testid="word-card">
      <ModeHead mode="word_select" label={headerLabel} info="Nghe câu, rồi chọn từ còn thiếu trong chỗ trống." />
      <div className="lu-gapline">
        {parts.length > 1 ? <>{parts[0]}{gap}{parts.slice(1).join(GAP)}</> : <>{sentence.text} {gap}</>}
      </div>
      {sentence.translationVi && <p className="sh-svi">{sentence.translationVi}</p>}
      <div className="lu-opts lu-words" role="radiogroup" aria-label="Chọn từ còn thiếu">
        {wordOptions.map((word, idx) => {
          const isChosen = selected === word;
          const isRight = same(word, targetWord);
          let cls = '';
          if (answered) cls = isRight ? 'lu-right' : isChosen ? 'lu-wrong' : 'lu-dim';
          else if (out.includes(word)) cls = 'lu-out';
          return (
            <button
              key={word} type="button" role="radio" aria-checked={isChosen} className={`lu-opt lu-wd ${cls}`}
              disabled={answered || out.includes(word)} onClick={() => choose(word)} data-testid="quiz-option"
            >
              <span className="lu-tx">{word}</span>
              <Kbd className="sh-d-only">{idx + 1}</Kbd>
            </button>
          );
        })}
      </div>
      {!answered && (
        <div className="lu-hintrow">
          <button type="button" className="sh-btn" onClick={useHint} disabled={wrongLeft.length <= 1} data-testid="hint-btn">
            <Lightbulb className="size-4" />Gợi ý: loại 1 đáp án
          </button>
        </div>
      )}
      <Reveal open={answered} testId="quiz-result">
        <div className="lu-result">
          <Feedback ok={ok} title={ok ? 'Chính xác' : 'Chưa đúng'}>
            {ok ? <>Từ đúng là “{targetWord}”.</> : <>Từ đúng trong câu là “{targetWord}”.</>}
          </Feedback>
          <div className="sh-ractions">
            <button type="button" className="sh-btn" onClick={onListen}><Volume2 className="size-4" />Nghe lại</button>
            <button type="button" className="sh-btn" onClick={reset} data-testid="redo-btn"><RotateCcw className="size-4" />Làm lại</button>
            <NextButton onNext={onNextSentence} show={hasNextSentence} />
          </div>
        </div>
      </Reveal>
    </article>
  );
});
WordSelectMode.displayName = 'WordSelectMode';
