import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Lightbulb, RotateCcw, Square, Volume2 } from 'lucide-react';
import type { ListeningSentence } from '../../../types';
import { soundFX } from '../../../utils/soundEffects';
import { ScoreRing, Kbd } from '../shadowing/parts';
import { scoreLabel } from '../shadowing/shadowLogic';

export interface DictationFillBlankModeProps {
  sentence: ListeningSentence;
  onComplete: (score: number, hintCount: number) => void;
  onReset?: (sentenceId: string) => void;
  onOpenNotes?: (word?: string) => void;
  isCompletedAlready?: boolean;
  activeWordIndex?: number;
  isPlaying?: boolean;
  onJumpToWord?: (startSeconds: number) => void;
  onPlayWordAudio?: (start: number, end: number) => void;
  onNextSentence?: () => void;
  hasNextSentence?: boolean;
  /** Lesson shell extras (design: Nghe / Gợi ý / Kiểm tra row, translation, header tags). */
  onListen?: () => void;
  translationOn?: boolean;
  headerLabel?: string;
  repLabel?: string | null;
}

interface WordToken {
  id: string;
  original: string;
  cleanWord: string;
  isTarget: boolean;
  prefix: string;
  suffix: string;
  targetIndex?: number;
  wordIndex: number;
  timestamp?: { start: number; end: number } | null;
}

const normalizeWord = (w: string) =>
  w.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '').trim();

export const DictationFillBlankMode: React.FC<DictationFillBlankModeProps> = ({
  sentence,
  onComplete,
  onReset,
  onOpenNotes,
  isCompletedAlready = false,
  activeWordIndex = -1,
  isPlaying = false,
  onJumpToWord,
  onPlayWordAudio,
  onNextSentence,
  hasNextSentence = false,
  onListen,
  translationOn = true,
  headerLabel,
  repLabel,
}) => {
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [hintsUsed, setHintsUsed] = useState(0);
  const [revealedChars, setRevealedChars] = useState<Record<number, number>>({});
  const [isSubmitted, setIsSubmitted] = useState(isCompletedAlready);
  const [isRedoing, setIsRedoing] = useState(false);
  const [showFeedback, setShowFeedback] = useState(isCompletedAlready);
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  // True once the learner submitted in this session: keep what they typed (wrong blanks stay visible).
  const submittedHereRef = useRef(false);

  const isSentenceCompleted = !isRedoing && (isSubmitted || isCompletedAlready);

  // Tokenize sentence into text and blank slots
  const { tokens, targetWordsList } = useMemo(() => {
    const rawTokens = sentence.text.split(/(\s+)/);
    let targets = (sentence.wordsToFill || []).map(normalizeWord).filter(Boolean);
    // Guarantee that short / single-word sentences always have 1 blank slot
    if (targets.length === 0) {
      const fallbackMatch = sentence.text.match(/[\w'-]+/);
      if (fallbackMatch) {
        targets = [normalizeWord(fallbackMatch[0])];
      }
    }
    const assignedTargets = new Set<number>();

    const parsedTokens: WordToken[] = [];
    let blankIndex = 0;
    let wordCounter = 0;

    rawTokens.forEach((tok, i) => {
      if (/^\s+$/.test(tok)) {
        parsedTokens.push({
          id: `space-${i}`,
          original: tok,
          cleanWord: '',
          isTarget: false,
          prefix: '',
          suffix: '',
          wordIndex: -1,
          timestamp: null,
        });
        return;
      }

      const currentWordIdx = wordCounter++;
      const currentWordTimestamp =
        sentence.words && sentence.words[currentWordIdx]
          ? sentence.words[currentWordIdx]
          : null;

      const match = tok.match(/^([^\w]*)([\w'-]+)([^\w]*)$/);
      if (!match) {
        parsedTokens.push({
          id: `tok-${i}`,
          original: tok,
          cleanWord: '',
          isTarget: false,
          prefix: '',
          suffix: '',
          wordIndex: currentWordIdx,
          timestamp: currentWordTimestamp,
        });
        return;
      }

      const prefix = match[1] || '';
      const word = match[2] || '';
      const suffix = match[3] || '';
      const clean = normalizeWord(word);

      // Check if this clean word is in targets
      const targetMatchIndex = targets.findIndex(
        (t, idx) => t === clean && !assignedTargets.has(idx)
      );

      if (targetMatchIndex !== -1) {
        assignedTargets.add(targetMatchIndex);
        parsedTokens.push({
          id: `blank-${blankIndex}`,
          original: tok,
          cleanWord: clean,
          isTarget: true,
          prefix,
          suffix,
          targetIndex: blankIndex,
          wordIndex: currentWordIdx,
          timestamp: currentWordTimestamp,
        });
        blankIndex++;
      } else {
        parsedTokens.push({
          id: `tok-${i}`,
          original: tok,
          cleanWord: clean,
          isTarget: false,
          prefix,
          suffix,
          wordIndex: currentWordIdx,
          timestamp: currentWordTimestamp,
        });
      }
    });

    return {
      tokens: parsedTokens,
      targetWordsList: targets,
    };
  }, [sentence.text, sentence.words, sentence.wordsToFill]);

  const totalBlanks = useMemo(
    () => tokens.filter((t) => t.isTarget).length,
    [tokens]
  );

  // Initialize inputs when sentence changes
  useEffect(() => {
    if (submittedHereRef.current) return;
    if (isCompletedAlready && !isRedoing) {
      // Prefill with exact answers if completed
      const prefilled: Record<number, string> = {};
      tokens.forEach((t) => {
        if (t.isTarget && t.targetIndex !== undefined) {
          prefilled[t.targetIndex] = t.cleanWord;
        }
      });
      setInputs(prefilled);
      setIsSubmitted(true);
      setShowFeedback(true);
    } else if (!isRedoing) {
      setInputs({});
      setHintsUsed(0);
      setRevealedChars({});
      setIsSubmitted(false);
      setShowFeedback(false);
      // Auto focus first input
      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 50);
    }
  }, [sentence.id, isCompletedAlready, tokens, isRedoing]);

  // Calculate correct blanks count
  const correctCount = useMemo(() => {
    let count = 0;
    tokens.forEach((t) => {
      if (t.isTarget && t.targetIndex !== undefined) {
        const val = normalizeWord(inputs[t.targetIndex] || '');
        if (val === t.cleanWord) count++;
      }
    });
    return count;
  }, [inputs, tokens]);

  const handleComplete = useCallback(() => {
    if (isSentenceCompleted) return;
    submittedHereRef.current = true;
    const active = document.activeElement as HTMLElement | null;
    if (active && active.tagName === 'INPUT') active.blur();
    setIsSubmitted(true);
    setIsRedoing(false);
    setShowFeedback(true);
    const allCorrect = tokens.every((t) => {
      if (!t.isTarget || t.targetIndex === undefined) return true;
      return normalizeWord(inputs[t.targetIndex] || '') === t.cleanWord;
    });
    if (allCorrect) {
      soundFX.playCorrect();
    } else {
      soundFX.playWrong();
    }
    // Chỉ ghi nhận "đạt" khi điền đúng mọi ô; nộp trống hoặc sai chỉ cho xem đáp án, không tính tiến độ.
    if (allCorrect) {
      const finalScore = Math.max(1, 10 - hintsUsed);
      onComplete(finalScore, hintsUsed);
    }
  }, [hintsUsed, inputs, isSentenceCompleted, onComplete, tokens]);

  // Auto-submit runs on a timer: always call the latest handler (it must see the final typed word).
  const handleCompleteRef = useRef(handleComplete);
  handleCompleteRef.current = handleComplete;
  const autoSubmitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (autoSubmitTimer.current) clearTimeout(autoSubmitTimer.current);
  }, []);

  // Handle single input change and auto-focus next
  const handleInputChange = (idx: number, cleanTarget: string, value: string) => {
    if (isSentenceCompleted) return;
    const newInputs = { ...inputs, [idx]: value };
    setInputs(newInputs);

    // If word matches correctly, auto advance to next blank
    if (normalizeWord(value) === cleanTarget) {
      soundFX.playWordPop();

      // Find next unfilled index
      const nextIdx = tokens
        .filter((t) => t.isTarget && t.targetIndex !== undefined && t.targetIndex > idx)
        .find((t) => normalizeWord(newInputs[t.targetIndex!] || '') !== t.cleanWord)
        ?.targetIndex;

      if (nextIdx !== undefined && inputRefs.current[nextIdx]) {
        inputRefs.current[nextIdx]?.focus();
      }

      // Check if all blanks are now correct for auto-submit
      const allCorrect = tokens.every((t) => {
        if (!t.isTarget || t.targetIndex === undefined) return true;
        return normalizeWord(newInputs[t.targetIndex] || '') === t.cleanWord;
      });

      if (allCorrect) {
        if (autoSubmitTimer.current) clearTimeout(autoSubmitTimer.current);
        autoSubmitTimer.current = setTimeout(() => handleCompleteRef.current(), 200);
      }
    }
  };

  // Hint button logic
  const handleUseHint = () => {
    if (isSentenceCompleted) return;
    // Find first unfilled or incorrect blank
    const targetToken = tokens.find(
      (t) =>
        t.isTarget &&
        t.targetIndex !== undefined &&
        normalizeWord(inputs[t.targetIndex] || '') !== t.cleanWord
    );

    if (!targetToken || targetToken.targetIndex === undefined) return;
    const idx = targetToken.targetIndex;
    const targetWord = targetToken.cleanWord;
    const currentChars = revealedChars[idx] || 0;

    setHintsUsed((prev) => prev + 1);

    if (currentChars >= targetWord.length - 1) {
      // Reveal entire word
      setInputs((prev) => ({ ...prev, [idx]: targetWord }));
      setRevealedChars((prev) => ({ ...prev, [idx]: targetWord.length }));
      inputRefs.current[idx]?.focus();
    } else {
      // Reveal next letter
      const nextCount = currentChars + 1;
      const partial = targetWord.slice(0, nextCount);
      setRevealedChars((prev) => ({ ...prev, [idx]: nextCount }));
      setInputs((prev) => ({ ...prev, [idx]: partial }));
      inputRefs.current[idx]?.focus();
    }
  };

  const handleReset = () => {
    submittedHereRef.current = false;
    setIsRedoing(true);
    setInputs({});
    setRevealedChars({});
    setHintsUsed(0);
    setIsSubmitted(false);
    setShowFeedback(false);
    onReset?.(sentence.id);
    setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 50);
  };

  // Keyboard shortcut Ctrl+Enter for submit (or next sentence if completed)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      if (isSentenceCompleted) {
        if (hasNextSentence && onNextSentence) {
          onNextSentence();
        }
      } else {
        handleComplete();
      }
    }
  };

  const accuracy = totalBlanks > 0 ? Math.round((correctCount / totalBlanks) * 100) : 100;
  const label = scoreLabel(accuracy);
  const blankClass = (idx: number, cleanWord: string) => {
    if (!isSentenceCompleted) return 'sh-blank';
    return `sh-blank ${normalizeWord(inputs[idx] || '') === cleanWord ? 'sh-ok' : 'sh-bad'}`;
  };

  const focusNextBlank = (idx: number) => {
    const next = tokens.find((t) => t.isTarget && t.targetIndex !== undefined && t.targetIndex > idx);
    if (next && next.targetIndex !== undefined && inputRefs.current[next.targetIndex]) {
      inputRefs.current[next.targetIndex]?.focus();
    } else {
      handleComplete();
    }
  };

  return (
    <article className="sh-card sh-scard" onKeyDown={handleKeyDown} data-testid="dictation-card">
      <div className="sh-scard-h">
        <span className="sh-eyebrow sh-num">{headerLabel}</span>
        <span className="sh-sp" />
        {repLabel && <span className="sh-tag sh-warn sh-num">{repLabel}</span>}
      </div>

      <div className={`sh-stext ${isPlaying ? 'sh-modelplay' : ''}`}>
        {tokens.map((token) => {
          if (token.wordIndex === -1) return <React.Fragment key={token.id}>{' '}</React.Fragment>;
          const isWordActive = isPlaying && activeWordIndex !== -1 && token.wordIndex === activeWordIndex;
          const isWordPassed = isPlaying && activeWordIndex !== -1 && token.wordIndex < activeWordIndex;
          const wordClass = `sh-w ${isWordActive ? 'sh-cur' : isWordPassed ? 'sh-said' : ''}`;

          if (!token.isTarget) {
            return (
              <span
                key={token.id}
                className={wordClass}
                onClick={() => { if (token.timestamp && onJumpToWord) onJumpToWord(token.timestamp.start); }}
              >
                {token.original}
              </span>
            );
          }

          const idx = token.targetIndex!;
          const currentVal = inputs[idx] || '';
          const wrong = isSentenceCompleted && normalizeWord(currentVal) !== token.cleanWord;
          return (
            <React.Fragment key={token.id}>
              {token.prefix}
              <input
                ref={(el) => { inputRefs.current[idx] = el; }}
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                readOnly={isSentenceCompleted}
                value={currentVal}
                style={{ width: `${token.cleanWord.length * 0.62 + 1.4}em` }}
                aria-label={`Ô trống ${idx + 1}`}
                className={blankClass(idx, token.cleanWord)}
                onChange={(e) => handleInputChange(idx, token.cleanWord, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                    e.preventDefault();
                    focusNextBlank(idx);
                  }
                }}
              />
              {wrong && <span className="sh-ans" data-testid="right-answer">{token.cleanWord}</span>}
              {token.suffix}
            </React.Fragment>
          );
        })}
      </div>
      <p className={`sh-svi ${translationOn ? '' : 'sh-off'}`}>{sentence.translationVi}</p>

      {!isSentenceCompleted ? (
        <>
          <div className="sh-actions">
            <button type="button" className="sh-btn sh-listen" onClick={onListen} data-testid="listen-btn">
              {isPlaying ? <Square className="size-5" fill="currentColor" /> : <Volume2 className="size-5" />}
              {isPlaying ? 'Dừng' : 'Nghe'} <Kbd className="sh-d-only">Space</Kbd>
            </button>
            <button type="button" className="sh-btn sh-listen" onClick={handleUseHint} disabled={correctCount === totalBlanks} data-testid="hint-btn">
              <Lightbulb className="size-5" />Gợi ý
            </button>
            <button type="button" className="sh-btn sh-primary sh-listen" style={{ marginLeft: 'auto' }} onClick={handleComplete} data-testid="check-btn">
              <Check className="size-5" />Kiểm tra <Kbd className="sh-d-only" >Ctrl Enter</Kbd>
            </button>
          </div>
          <p className="sh-extend">
            Nghe câu, gõ các từ còn thiếu vào ô trống. Bấm <b>Gợi ý</b> để hiện thêm chữ cái
            {hintsUsed > 0 && <> (đã dùng {hintsUsed} gợi ý, trừ {hintsUsed} điểm)</>}.
          </p>
        </>
      ) : (
        <div className="sh-result-wrap sh-open">
          <div>
            <div className="sh-result" data-testid="dictation-result">
              <ScoreRing score={accuracy} tone={label.ring} />
              <div className="sh-rinfo">
                <h3>{label.label}<span className={`sh-tag sh-${label.tone} sh-num`}>{correctCount}/{totalBlanks} ô đúng</span></h3>
                <p>
                  {correctCount === totalBlanks
                    ? 'Bạn nghe rất chuẩn!'
                    : 'Từ đúng hiện ở ô màu xanh bên cạnh các ô sai. Câu này chưa được tính, bấm Làm lại để thử lại.'}
                  {sentence.phoneticUs && <> Phát âm chuẩn: /{sentence.phoneticUs}/.</>}
                </p>
              </div>
              <div className="sh-ractions">
                <button type="button" className="sh-btn" onClick={onListen}>
                  <Volume2 className="size-5" />Nghe lại
                </button>
                <button type="button" className="sh-btn" onClick={handleReset} data-testid="redo-btn">
                  <RotateCcw className="size-5" />Làm lại
                </button>
                {onOpenNotes && (
                  <button type="button" className="sh-btn" onClick={() => onOpenNotes(sentence.wordsToFill?.[0])}>
                    Ghi chú từ vựng
                  </button>
                )}
                {hasNextSentence && onNextSentence && (
                  <button type="button" className="sh-btn sh-primary" onClick={onNextSentence} data-testid="next-btn">
                    Câu tiếp <ArrowRight className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
