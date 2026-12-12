import React, { useMemo, useState } from 'react';
import { Check, Lightbulb, RotateCcw, Volume2 } from 'lucide-react';
import type { ListeningSentence } from '../../../types';
import { soundFX } from '../../../utils/soundEffects';
import { Kbd, ScoreRing } from '../shadowing/parts';
import { TRANSCRIBE_PASS_RATIO, diffWords, letterHint, transcribeStats } from './modeLogic';
import { ModeHead, NextButton, Reveal } from './QuizParts';

export interface ListenTranscribeModeProps {
  sentence: ListeningSentence;
  onComplete: (score: number, hintCount: number) => void;
  onReset?: (sentenceId: string) => void;
  isCompletedAlready?: boolean;
  headerLabel?: string;
  onListen?: () => void;
  onNextSentence?: () => void;
  hasNextSentence?: boolean;
  onAttempt?: (correct: boolean) => void;
}

const PASS_RATIO = TRANSCRIBE_PASS_RATIO;

export const ListenTranscribeMode: React.FC<ListenTranscribeModeProps> = ({
  sentence, onComplete, onReset, isCompletedAlready = false, headerLabel, onListen, onNextSentence, hasNextSentence = false, onAttempt,
}) => {
  const [typed, setTyped] = useState(isCompletedAlready ? sentence.text : '');
  const [submitted, setSubmitted] = useState(isCompletedAlready);
  const [percent, setPercent] = useState(isCompletedAlready ? 100 : 0);
  const [hints, setHints] = useState(0);
  const [hintOn, setHintOn] = useState(false);

  const stats = useMemo(() => transcribeStats(typed, sentence.text), [typed, sentence.text]);
  const parts = useMemo(() => (submitted ? diffWords(typed, sentence.text) : []), [submitted, typed, sentence.text]);

  const submit = () => {
    if (!typed.trim() || submitted) return;
    const ratio = stats.ratio;
    setPercent(Math.round(ratio * 100));
    setSubmitted(true);
    const pass = ratio >= PASS_RATIO;
    onAttempt?.(pass);
    if (pass) {
      soundFX.playCorrect();
      onComplete(Math.max(1, Math.round(ratio * 10)), hints);
    } else {
      // Below the pass mark the answer is shown but the sentence is not counted.
      soundFX.playWrong();
    }
  };

  const reset = () => {
    setTyped(''); setSubmitted(false); setPercent(0); setHints(0); setHintOn(false);
    onReset?.(sentence.id);
  };

  const tone = percent >= 80 ? '' : percent >= 50 ? 'khá' : 'kem';
  const label = percent >= 80 ? 'Tốt' : percent >= 50 ? 'Khá' : 'Cần luyện';
  const pass = percent >= PASS_RATIO * 100;

  return (
    <article className="sh-card sh-scard" data-testid="transcribe-card">
      <ModeHead mode="transcribe" label={headerLabel} info="Nghe rồi gõ lại cả câu. Không cần viết hoa hay đúng dấu câu." />
      <textarea
        className="lu-cpin" rows={3} value={typed} readOnly={submitted} data-testid="transcribe-input"
        onChange={(e) => setTyped(e.target.value)}
        onFocus={(e) => { const el = e.currentTarget; window.setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 250); }}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submit(); } }}
        placeholder="Gõ câu tiếng Anh bạn nghe được vào đây..."
        aria-label="Câu bạn nghe được" autoCapitalize="off" spellCheck={false}
      />
      {hintOn && !submitted && <p className="lu-cphint" data-testid="letter-hint"><Lightbulb className="size-4 shrink-0" />{letterHint(sentence.text)}</p>}
      {!submitted && (
        <div className="sh-actions">
          <button type="button" className="sh-btn sh-listen" onClick={onListen}><Volume2 className="size-5" />Nghe lại</button>
          <button type="button" className="sh-btn sh-listen" onClick={() => { if (!hintOn) setHints((h) => h + 1); setHintOn(true); }} disabled={hintOn}>
            <Lightbulb className="size-5" />Gợi ý
          </button>
          <button type="button" className="sh-btn sh-primary sh-listen" style={{ marginLeft: 'auto' }} onClick={submit} disabled={!typed.trim()} data-testid="check-btn">
            <Check className="size-5" />Kiểm tra <Kbd className="sh-d-only lu-kbd-on">Ctrl Enter</Kbd>
          </button>
        </div>
      )}
      <Reveal open={submitted} testId="transcribe-result">
        <div className="sh-result" data-testid="transcribe-score" data-percent={percent}>
          <ScoreRing score={percent} tone={tone as '' | 'khá' | 'kem'} />
          <div className="sh-rinfo">
            <h3>{label}<span className={`sh-tag ${pass ? 'sh-ok' : 'sh-bad'} sh-num`}>{stats.matches}/{stats.total} từ đúng</span></h3>
            <p>{pass ? 'So sánh bài của bạn với đáp án ở dưới.' : 'Dưới 70% nên câu này chưa được tính. Bấm Làm lại để thử lần nữa.'}</p>
            <div className="sh-legend"><span><i style={{ background: 'rgb(var(--color-accent-green))' }} />Đúng</span><span><i style={{ background: 'rgb(var(--color-accent-red))' }} />Sai</span><span><i style={{ background: 'rgb(var(--color-brand-primary))' }} />Thiếu</span></div>
          </div>
          <div className="lu-diffbox" style={{ gridColumn: '1/-1' }}>
            <span className="sh-eyebrow">Bài của bạn so với đáp án</span>
            <div className="lu-difft" data-testid="diff">
              {parts.map((p, i) => {
                if (p.kind === 'eq') return <span key={i} className="lu-df lu-eq">{p.word}</span>;
                if (p.kind === 'swap') return <span key={i} className="lu-df lu-swap"><s>{p.typed}</s><b>{p.word}</b></span>;
                if (p.kind === 'miss') return <span key={i} className="lu-df lu-miss">{p.word}</span>;
                return <span key={i} className="lu-df lu-extra"><s>{p.typed}</s></span>;
              })}
            </div>
            {sentence.translationVi && <p className="sh-svi">{sentence.translationVi}</p>}
          </div>
          <div className="sh-ractions">
            <button type="button" className="sh-btn" onClick={onListen}><Volume2 className="size-4" />Nghe lại</button>
            <button type="button" className="sh-btn" onClick={reset} data-testid="redo-btn"><RotateCcw className="size-4" />Làm lại</button>
            <NextButton onNext={onNextSentence} show={hasNextSentence} />
          </div>
        </div>
      </Reveal>
    </article>
  );
};
