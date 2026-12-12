import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { Lightbulb, RotateCcw, Volume2 } from 'lucide-react';
import type { ListeningSentence } from '../../../types';
import { soundFX } from '../../../utils/soundEffects';
import { Kbd } from '../shadowing/parts';
import { buildMeaningOptions } from './modeLogic';
import { Feedback, ModeHead, NextButton, Reveal, type QuizHandle } from './QuizParts';

export interface MeaningSelectModeProps {
  sentence: ListeningSentence;
  onComplete: (score: number, hintCount: number) => void;
  onReset?: (sentenceId: string) => void;
  isCompletedAlready?: boolean;
  onNextSentence?: () => void;
  hasNextSentence?: boolean;
  /** Other sentences of the set: their Vietnamese meanings fill in the wrong choices when the sentence has few. */
  pool?: ListeningSentence[];
  headerLabel?: string;
  onListen?: () => void;
  /** Reports each answer so the list can mark wrong ones (not saved anywhere). */
  onAttempt?: (correct: boolean) => void;
}

export const MeaningSelectMode = forwardRef<QuizHandle, MeaningSelectModeProps>(({
  sentence, onComplete, onReset, isCompletedAlready = false, onNextSentence, hasNextSentence = false, pool = [],
  headerLabel, onListen, onAttempt,
}, ref) => {
  // The learner hears the English sentence and picks its Vietnamese meaning. The wrong choices stored with
  // the sentence are Vietnamese too, so the right one must be Vietnamese as well (an English option would stand out).
  const correctOption = sentence.translationVi?.trim() || sentence.text;
  const [selected, setSelected] = useState<string | null>(isCompletedAlready ? correctOption : null);
  const [answered, setAnswered] = useState(isCompletedAlready);
  const [resetCount, setResetCount] = useState(0);
  const [out, setOut] = useState<string[]>([]);
  const [hints, setHints] = useState(0);

  const options = useMemo(
    () => buildMeaningOptions(correctOption, sentence.distractors || [], pool.filter((p) => p.id !== sentence.id).map((p) => p.translationVi || '')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sentence.id, sentence.text, sentence.distractors, correctOption, resetCount],
  );

  const choose = (option: string) => {
    if (answered || out.includes(option)) return;
    setSelected(option);
    setAnswered(true);
    const ok = option === correctOption;
    onAttempt?.(ok);
    if (ok) {
      soundFX.playCorrect();
      onComplete(10, hints);
    } else {
      // A wrong pick shows the answer but does not count the sentence as done.
      soundFX.playWrong();
    }
  };

  const wrongLeft = options.filter((o) => o !== correctOption && !out.includes(o));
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
    choose: (n) => { const o = options[n - 1]; if (o) choose(o); },
    hint: useHint,
  }));

  const ok = selected === correctOption;
  return (
    <article className="sh-card sh-scard" data-testid="meaning-card">
      <ModeHead mode="mean_select" label={headerLabel} info="Nghe câu tiếng Anh, rồi chọn câu khớp với nghĩa tiếng Việt dưới đây." />
      <div className="lu-prompt">
        <span className="sh-eyebrow">{answered ? 'Câu tiếng Anh' : 'Bấm phát để nghe câu'}</span>
        <p>{answered ? `“${sentence.text}”` : 'Nghe câu tiếng Anh, rồi chọn nghĩa đúng.'}</p>
      </div>
      <div className="lu-opts" role="radiogroup" aria-label="Chọn nghĩa tiếng Việt">
        {options.map((option, idx) => {
          const isChosen = selected === option;
          const isRight = option === correctOption;
          let cls = '';
          if (answered) cls = isRight ? 'lu-right' : isChosen ? 'lu-wrong' : 'lu-dim';
          else if (out.includes(option)) cls = 'lu-out';
          return (
            <button
              key={option} type="button" role="radio" aria-checked={isChosen} className={`lu-opt ${cls}`}
              disabled={answered || out.includes(option)} onClick={() => choose(option)} data-testid="quiz-option"
            >
              <span className="lu-lt">{String.fromCharCode(65 + idx)}</span>
              <span className="lu-tx">{option}</span>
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
            {ok ? 'Bạn nghe đúng rồi.' : 'Câu đúng được tô xanh. Hãy nghe lại và so sánh với câu bạn chọn.'}
            {' '}<span className="lu-ref">{sentence.text}</span>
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
MeaningSelectMode.displayName = 'MeaningSelectMode';
