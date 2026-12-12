import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Headphones, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import type { SentenceVocabItem } from '../../../services/listening';
import { Kbd, ScoreRing } from './parts';
import {
  EXTEND_MAX,
  countWrong,
  isPass,
  mapServerError,
  scoreLabel,
  type ShadowState,
  type ShadowWord,
} from './shadowLogic';

const fmtSeconds = (n: number) => n.toFixed(1).replace('.', ',');

/** Waveform bars driven by the real microphone level (design `.wave`). */
const Wave: React.FC<{ getLevel: () => number }> = ({ getLevel }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const bars = Array.from(ref.current?.children ?? []) as HTMLElement[];
    let tick = 0;
    const id = window.setInterval(() => {
      tick += 1;
      const level = getLevel();
      bars.forEach((bar, i) => {
        const wobble = 0.45 + 0.55 * Math.abs(Math.sin(tick * 0.55 + i * 0.7));
        bar.style.height = `${6 + level * 32 * wobble}px`;
      });
    }, reduce ? 250 : 70);
    return () => window.clearInterval(id);
  }, [getLevel]);
  return (
    <div ref={ref} className="sh-wave" aria-label="Đang thu âm" role="img">
      {Array.from({ length: 28 }, (_, i) => <i key={i} />)}
    </div>
  );
};

interface Props {
  index: number;
  total: number;
  words: string[];
  translation: string;
  translationOn: boolean;
  bestScore: number | null;
  vocab: SentenceVocabItem[];
  vocabMatch: number[];
  /** Karaoke during "Nghe" (model audio). */
  modelPlaying: boolean;
  activeWord: number;
  repInfo: { k: number; n: number } | null;
  state: ShadowState;
  getLevel: () => number;
  hasAttempt: boolean;
  attemptPlaying: boolean;
  selWord: number | null;
  onSelectWord: (i: number | null) => void;
  extendTotal: number;
  onExtend: () => void;
  hasNext: boolean;
  onListen: () => void;
  onMic: () => void;
  onNext: () => void;
  onPlayAttempt: () => void;
  onWordModel: (i: number) => void;
}

export const ShadowCard: React.FC<Props> = ({
  index, total, words, translation, translationOn, bestScore, vocab, vocabMatch, modelPlaying, activeWord, repInfo,
  state, getLevel, hasAttempt, attemptPlaying, selWord, onSelectWord, extendTotal, onExtend, hasNext, onListen, onMic, onNext,
  onPlayAttempt, onWordModel,
}) => {
  const { phase } = state;
  const busy = phase === 'connecting' || phase === 'listening';
  const showResult = phase === 'result' && state.score !== null;

  // The result block keeps its last content while it folds away.
  const [shown, setShown] = useState<{ score: number; words: ShadowWord[] } | null>(null);
  useEffect(() => {
    if (showResult) setShown({ score: state.score as number, words: state.words });
  }, [showResult, state.score, state.words]);

  const label = shown ? scoreLabel(shown.score) : null;
  const wrong = shown ? countWrong(shown.words) : 0;
  const sel = shown && selWord !== null ? shown.words.find((w) => w.i === selWord) : undefined;
  const error = phase === 'error' && state.error ? state.error : null;
  const errorInfo = error ? mapServerError(error.code, error.message) : null;

  const wordClass = (i: number): string => {
    const cls = ['sh-w'];
    if (phase === 'result' && shown) {
      const w = shown.words[i];
      if (w?.state === 'ok') cls.push('sh-ok');
      else if (w?.state === 'bad') { cls.push('sh-bad'); if (selWord === i) cls.push('sh-sel'); }
    } else if (phase === 'connecting' || phase === 'listening' || phase === 'scoring') {
      const w = state.words[i];
      if (w?.state === 'ok') cls.push('sh-ok');
      else if (w?.state === 'bad') cls.push('sh-bad');
      else if (w?.state === 'current' && phase === 'listening') cls.push('sh-cur');
    } else if (modelPlaying) {
      if (i === activeWord) cls.push('sh-cur');
      else if (i < activeWord) cls.push('sh-said');
    }
    if (vocabMatch[i] >= 0) cls.push('sh-vocab-w');
    return cls.join(' ');
  };

  const stextClass = ['sh-stext', modelPlaying ? 'sh-modelplay' : '', busy || phase === 'scoring' ? 'sh-listening' : ''].join(' ');

  const renderWord = (word: string, i: number) => {
    const item = vocabMatch[i] >= 0 ? vocab[vocabMatch[i]] : undefined;
    const isBadClickable = phase === 'result' && shown?.words[i]?.state === 'bad';
    const text = <>{word}</>;
    if (isBadClickable) {
      return (
        <span
          key={i}
          className={wordClass(i)}
          data-w={i}
          role="button"
          tabIndex={0}
          aria-label={`Xem cách sửa từ ${word}`}
          onClick={() => onSelectWord(selWord === i ? null : i)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onSelectWord(i); } }}
        >
          {text}
        </span>
      );
    }
    if (item) {
      return (
        <Popover key={i}>
          <PopoverTrigger asChild>
            <span
              className={wordClass(i)}
              data-w={i}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
            >{text}</span>
          </PopoverTrigger>
          <PopoverContent className="sh-popcard sh-vocab-pop" align="start">
            <b>{item.term}</b>
            {item.ipa && <span className="sh-ipa">{item.ipa}</span>}
            {item.pos && <span className="sh-pos">{item.pos}.</span>}
            <p>{item.meaningVi}</p>
          </PopoverContent>
        </Popover>
      );
    }
    return <span key={i} className={wordClass(i)} data-w={i}>{text}</span>;
  };

  const micRecording = busy;
  const micLabel = micRecording ? 'Dừng nói (R)' : 'Bấm để nói theo (R)';

  return (
    <article className="sh-card sh-scard" data-testid="shadow-card">
      <div className="sh-scard-h">
        <span className="sh-eyebrow sh-num">Câu {index + 1}/{total}</span>
        {bestScore !== null && (
          <span className={`sh-tag sh-${scoreLabel(bestScore).tone} sh-num`}>Điểm cao nhất {bestScore}</span>
        )}
        <span className="sh-sp" />
        {repInfo && <span className="sh-tag sh-warn sh-num">Lặp {repInfo.k}/{repInfo.n}</span>}
      </div>

      <div className={stextClass} id="sh-stext">
        {words.map((w, i) => (
          <React.Fragment key={i}>
            {i > 0 && ' '}
            {renderWord(w, i)}
          </React.Fragment>
        ))}
      </div>
      <p className={`sh-svi ${translationOn ? '' : 'sh-off'}`}>{translation}</p>

      <div className="sh-actions">
        <button type="button" className="sh-btn sh-listen" onClick={onListen} data-testid="listen-btn">
          {modelPlaying ? <Square className="size-5" fill="currentColor" /> : <Volume2 className="size-5" />}
          {modelPlaying ? 'Dừng' : 'Nghe'} <Kbd className="sh-d-only">Space</Kbd>
        </button>
        <button
          type="button"
          className={`sh-mic ${micRecording ? 'sh-rec' : ''}`}
          onClick={onMic}
          disabled={phase === 'scoring'}
          aria-label={micLabel}
          data-testid="mic-btn"
        >
          {micRecording ? <Square className="size-7" fill="currentColor" /> : <Mic className="size-7" />}
        </button>
        {busy && phase === 'listening' ? (
          <Wave getLevel={getLevel} />
        ) : phase === 'connecting' ? (
          <p className="sh-hint" role="status"><b>Đang kết nối…</b><br /><span className="sh-listen-note">Cho phép micro nếu trình duyệt hỏi, rồi nói theo câu mẫu.</span></p>
        ) : phase === 'scoring' ? (
          <p className="sh-hint" role="status"><b>Đang chấm điểm…</b></p>
        ) : errorInfo ? (
          <p className="sh-hint sh-err" role="alert">{errorInfo.message}{errorInfo.retry && <><br /><span className="sh-listen-note">Bấm micro để thử lại.</span></>}</p>
        ) : phase === 'result' ? (
          <p className="sh-hint" style={{ minWidth: 0 }}>
            {wrong > 0 ? <>Bấm vào <b style={{ color: 'rgb(var(--color-accent-red))' }}>từ màu đỏ</b> để xem cách sửa.</> : <b>Phát âm rất chuẩn, tiếp tục nào!</b>}
          </p>
        ) : (
          <p className="sh-hint">
            <b>Nghe câu mẫu, rồi bấm micro và nói theo.</b><br />
            <span className="sh-d-only">Phím <Kbd>R</Kbd> để bắt đầu / dừng nói.</span>
          </p>
        )}
      </div>

      <div className={`sh-result-wrap ${showResult ? 'sh-open' : ''}`} data-testid="result-wrap">
        <div>
          {shown && label && (
            <div className="sh-result" data-testid="result">
              <ScoreRing score={shown.score} tone={label.ring} />
              <div className="sh-rinfo">
                <h3>
                  {label.label}
                  <span className={`sh-tag ${isPass(shown.score) ? 'sh-ok' : 'sh-warn'}`}>{isPass(shown.score) ? 'Đã đạt' : 'Chưa đạt'}</span>
                </h3>
                <p>
                  {wrong > 0
                    ? `${wrong} từ cần luyện thêm trong ${shown.words.length} từ.`
                    : `Cả ${shown.words.length} từ đều rõ và đúng âm.`}
                </p>
                <div className="sh-legend">
                  <span><i style={{ background: 'rgb(var(--color-accent-green))' }} />Chuẩn</span>
                  <span><i style={{ background: 'rgb(var(--color-accent-red))' }} />Cần luyện</span>
                </div>
              </div>
              <div className={`sh-detail ${sel ? 'sh-open' : ''}`}>
                <div>
                  {sel && (
                    <div className="sh-dbox" data-testid="word-detail">
                      <div className="sh-ph">
                        <div><em>Từ</em><b style={{ fontSize: 17 }}>{sel.word.replace(/[.,?!;:"]/g, '')}</b></div>
                        {sel.phonemes && sel.phonemes.length > 0 && (
                          <>
                            <div>
                              <em>Chuẩn</em>
                              <code className="sh-good">/{sel.phonemes.map((p) => p.expected).join('')}/</code>
                            </div>
                            <div>
                              <em>Bạn nói</em>
                              <code className="sh-wrong">/{sel.phonemes.map((p) => (p.heard || '·')).join('')}/</code>
                            </div>
                          </>
                        )}
                      </div>
                      <div className="sh-tip">
                        <small>Mẹo sửa</small>
                        {sel.tip || 'Từ này nghe chưa rõ. Bạn thử đọc chậm hơn và tròn âm từng chữ nhé.'}
                      </div>
                      <button type="button" className="sh-btn sh-sm" onClick={() => onWordModel(sel.i)}>
                        <Volume2 className="size-4" />Nghe từ này
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="sh-ractions">
                <button type="button" className="sh-btn" onClick={onPlayAttempt} disabled={!hasAttempt} data-testid="play-attempt">
                  {attemptPlaying ? <Square className="size-5" fill="currentColor" /> : <Headphones className="size-5" />}
                  {attemptPlaying ? 'Đang phát…' : 'Nghe lại giọng mình'}
                </button>
                <button type="button" className="sh-btn" onClick={onListen}>
                  <Volume2 className="size-5" />Nghe mẫu
                </button>
                <button type="button" className="sh-btn" onClick={onMic} data-testid="retry-btn">
                  <RotateCcw className="size-5" />Thử lại <Kbd className="sh-d-only">R</Kbd>
                </button>
                {hasNext && (
                  <button type="button" className="sh-btn sh-primary" onClick={onNext} data-testid="next-btn">
                    Câu tiếp <ArrowRight className="size-4" /> <Kbd className="sh-d-only" >Enter</Kbd>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="sh-extend" id="sh-extend">
        Câu bị cụt chữ cuối?{' '}
        <ExtendButton total={extendTotal} onExtend={onExtend} />
      </p>
    </article>
  );
};

const ExtendButton: React.FC<{ total: number; onExtend: () => void }> = ({ total, onExtend }) => (
  <>
    <button type="button" onClick={onExtend} disabled={total >= EXTEND_MAX} data-testid="extend-btn">
      {total >= EXTEND_MAX ? 'Đã nới tối đa' : 'Nới thêm 0,3 giây'}
    </button>
    {total > 0 && <span> (đã nới +{fmtSeconds(total)} giây)</span>}
  </>
);
