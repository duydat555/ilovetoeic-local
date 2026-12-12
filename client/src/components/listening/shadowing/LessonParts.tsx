import React, { useEffect, useRef } from 'react';
import { Check, Eye, Loader2, Plus } from 'lucide-react';
import type { ListeningSentence } from '../../../types';
import type { SentenceVocabItem } from '../../../services/listening';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../ui/sheet';
import { scoreLabel } from './shadowLogic';
import {
  MODES, groupChip, groupLabel, hidesAnswers, pendingStatus, type LessonMode, type SentenceGroup,
} from './lessonModes';

export type { LessonMode } from './lessonModes';
export type SubMode = 'both' | 'en' | 'vi' | 'off';
export type VocabState = { status: 'loading' | 'ok' | 'error'; items: SentenceVocabItem[] };
export type AddState = 'idle' | 'adding' | 'added';

/* ---------------- subtitles on the video ---------------- */

export const Subtitle: React.FC<{
  words: string[];
  translation: string;
  activeWord: number;
  playing: boolean;
  subMode: SubMode;
  hidden?: boolean;
  masked?: boolean;
}> = ({ words, translation, activeWord, playing, subMode, hidden, masked }) => {
  if (hidden || subMode === 'off') return null;
  const showEn = subMode !== 'vi';
  const showVi = subMode !== 'en' && Boolean(translation);
  return (
    <div className="sh-sub" aria-live="off" data-testid="subtitle">
      {showEn && (
        <span className={`sh-en ${masked ? 'lu-masked-txt' : ''}`}>
          {words.map((w, i) => (
            <React.Fragment key={i}>
              {i > 0 && ' '}
              <span className={`sh-w ${playing && i === activeWord ? 'sh-cur' : i < activeWord ? 'sh-said' : ''}`}>{w}</span>
            </React.Fragment>
          ))}
        </span>
      )}
      {showVi && (
        <div>
          {subMode === 'vi'
            ? <span className="sh-vi" style={{ fontSize: 'clamp(14px,2vw,19px)', color: '#fff', fontWeight: 600 }}>{translation}</span>
            : <span className="sh-vi">{translation}</span>}
        </div>
      )}
    </div>
  );
};

/* ---------------- vocabulary card ---------------- */

export const VocabCard: React.FC<{
  state: VocabState | undefined;
  locked: boolean;
  added: Record<string, AddState>;
  onAdd: (item: SentenceVocabItem) => void;
}> = ({ state, locked, added, onAdd }) => {
  const count = state?.status === 'ok' ? state.items.length : 0;
  return (
    <section className="sh-card sh-vcard" data-testid="vocab-card" aria-label="Từ vựng nên học">
      <div className="sh-vh">
        <h2>Từ vựng nên học{count > 0 && <span className="sh-num">· {count}</span>}</h2>
      </div>
      {locked ? (
        <div className="sh-vlocked"><Eye className="size-5" /> Từ vựng sẽ hiện sau khi bạn làm xong câu này.</div>
      ) : !state || state.status === 'loading' ? (
        <div className="sh-vskel" role="status" aria-label="Đang gợi ý từ vựng"><i style={{ width: '46%' }} /><i style={{ width: '72%' }} /><i style={{ width: '38%' }} /></div>
      ) : state.status === 'error' || state.items.length === 0 ? (
        <div className="sh-skelnote">Chưa gợi ý được từ vựng cho câu này.</div>
      ) : (
        state.items.map((item) => {
          const status = added[item.term.toLowerCase()] ?? 'idle';
          return (
            <div className="sh-vrow" key={item.term}>
              <div className="sh-t">
                <b>{item.term}</b>
                {item.ipa && <span className="sh-ipa">{item.ipa}</span>}
                {item.pos && <span className="sh-pos">{item.pos}.</span>}
                <p>{item.meaningVi}</p>
              </div>
              <button
                type="button"
                className={`sh-btn sh-sm ${status === 'added' ? 'sh-added' : ''}`}
                disabled={status !== 'idle'}
                onClick={() => onAdd(item)}
                data-testid="add-card"
              >
                {status === 'adding' ? <><Loader2 className="size-4 animate-spin" />Đang thêm…</>
                  : status === 'added' ? <><Check className="size-4" />Đã thêm</>
                  : <><Plus className="size-4" />Tạo thẻ</>}
              </button>
            </div>
          );
        })
      )}
    </section>
  );
};

/* ---------------- sentence list ---------------- */

/** Group filter: "Tất cả" and one chip per conversation / picture / talk (Part 1-4 sets). */
export const GroupFilter: React.FC<{
  groups: SentenceGroup[];
  part: string | undefined;
  value: number | null;
  onChange: (group: number | null) => void;
}> = ({ groups, part, value, onChange }) => {
  if (groups.length === 0) return null;
  return (
    <div className="lu-gfilter" role="group" aria-label="Lọc theo nhóm câu" data-testid="group-filter">
      <button type="button" className="sh-chip sh-sm" aria-pressed={value === null} onClick={() => onChange(null)}>Tất cả</button>
      {groups.map((g) => (
        <button key={g.groupIndex} type="button" className="sh-chip sh-sm" aria-pressed={value === g.groupIndex} onClick={() => onChange(g.groupIndex)}>
          {groupChip(part, g.groupIndex)}
        </button>
      ))}
    </div>
  );
};

export const SentenceList: React.FC<{
  sentences: ListeningSentence[];
  index: number;
  mode: LessonMode;
  passed: Set<string>;
  scores: Record<string, number>;
  revealId: string | null;
  onGo: (i: number) => void;
  /** Indexes to list (group filter); default all. */
  visible?: number[];
  groups?: SentenceGroup[];
  part?: string;
  wrong?: Set<string>;
  /** "Che chữ": every line but the current one is blurred. */
  masked?: boolean;
  autoScroll?: boolean;
}> = ({ sentences, index, mode, passed, scores, revealId, onGo, visible, groups = [], part, wrong, masked = false, autoScroll = true }) => {
  const bodyRef = useRef<HTMLDivElement>(null);

  // Keep the active row in view inside the list (not the whole page).
  useEffect(() => {
    const body = bodyRef.current;
    const row = body?.querySelector<HTMLElement>('.sh-li.sh-cur');
    if (!autoScroll || !body || !row) return;
    const top = row.offsetTop - body.offsetTop;
    if (top < body.scrollTop) body.scrollTop = top - 8;
    else if (top + row.offsetHeight > body.scrollTop + body.clientHeight) body.scrollTop = top + row.offsetHeight - body.clientHeight + 8;
  }, [index, sentences.length, autoScroll]);

  const watch = mode === 'watch';
  const quiz = Boolean(MODES[mode].quiz);
  const indexes = visible ?? sentences.map((_, i) => i);
  const rows: React.ReactNode[] = [];
  let lastGroup = -1;
  indexes.forEach((i) => {
    const s = sentences[i];
    const g = s.groupIndex || 1;
    if (groups.length > 0 && g !== lastGroup) {
      const info = groups.find((x) => x.groupIndex === g);
      rows.push(
        <div key={`g${g}`} className="lu-gh" role="presentation" data-testid="group-header">
          <span>{groupLabel(part, g)}</span>
          {info && <small className="sh-num">Câu {info.startIndex + 1} - {info.endIndex + 1}</small>}
        </div>,
      );
    }
    lastGroup = g;
    const score = scores[s.id];
    const done = passed.has(s.id);
    const cur = i === index;
    const hasScore = typeof score === 'number';
    // Exercise modes never show the answer in the list; a sentence that is not passed yet shows a frame only.
    const showText = !hidesAnswers(mode) || done;
    const tone = hasScore ? scoreLabel(score) : null;
    const words = s.text.split(/\s+/).filter(Boolean);
    const pending = !done ? pendingStatus(mode, s, Boolean(wrong?.has(s.id))) : null;
    rows.push(
      <button
        key={s.id}
        type="button"
        className={`sh-li ${cur ? 'sh-cur' : ''} ${done ? 'sh-done' : ''} ${revealId === s.id ? 'sh-reveal' : ''} ${masked && !cur ? 'lu-masked' : ''}`}
        aria-current={cur}
        onClick={() => onGo(i)}
        data-testid="sentence-row"
      >
        <span className="sh-n sh-num">{i + 1}</span>
        <span className="sh-tx">
          {showText ? (
            <>
              <span className="sh-clamp" style={{ display: '-webkit-box' }}>{s.text}</span>
              {watch && s.translationVi && <span className="sh-vi">{s.translationVi}</span>}
            </>
          ) : (
            <span className="sh-skel" aria-label="Câu chưa mở">
              {words.map((w, k) => <i key={k} style={{ width: Math.max(14, w.length * 6.2) }} />)}
            </span>
          )}
        </span>
        {mode === 'shadowing' && tone && (
          <span className={`sh-tg sh-tag sh-${tone.tone} sh-num`}>{score} · {tone.label}</span>
        )}
        {mode !== 'shadowing' && done && !MODES[mode].continuous && (
          <span className="sh-tg sh-tag sh-ok">{mode === 'dictation' ? 'Đã xong' : quiz || mode === 'transcribe' || mode === 'listen_check' ? 'Đúng' : 'Đã xong'}</span>
        )}
        {pending && <span className={`sh-tg sh-tag ${wrong?.has(s.id) ? 'sh-bad' : ''} lu-pend`}>{pending}</span>}
      </button>,
    );
  });
  return <div className="sh-lbody" ref={bodyRef} data-testid="sentence-list">{rows}</div>;
};

/* ---------------- sentence grid (dialog on desktop, bottom sheet on phone) ---------------- */

export const GridSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phone: boolean;
  sentences: ListeningSentence[];
  index: number;
  passed: Set<string>;
  scores: Record<string, number>;
  mode: LessonMode;
  onGo: (i: number) => void;
  groups?: SentenceGroup[];
  part?: string;
}> = ({ open, onOpenChange, phone, sentences, index, passed, scores, mode, onGo, groups = [], part }) => {
  const [group, setGroup] = React.useState<number | null>(null);
  const passedCount = sentences.filter((s) => passed.has(s.id)).length;
  const body = (
    <>
      <div className="sh-sheet-head">
        {phone ? <SheetTitle className="sh-sheet-title">Chọn câu</SheetTitle> : <DialogTitle className="sh-sheet-title">Chọn câu</DialogTitle>}
        {phone
          ? <SheetDescription className="sh-sub2">{mode === 'watch' ? `Có ${sentences.length} câu. Chọn một câu để xem.` : `Đã đạt ${passedCount}/${sentences.length} câu. Chọn một câu để luyện.`}</SheetDescription>
          : <DialogDescription className="sh-sub2">{mode === 'watch' ? `Có ${sentences.length} câu. Chọn một câu để xem.` : `Đã đạt ${passedCount}/${sentences.length} câu. Chọn một câu để luyện.`}</DialogDescription>}
      </div>
      <GroupFilter groups={groups} part={part} value={group} onChange={setGroup} />
      <div className="sh-tiles" data-testid="grid-tiles">
        {sentences.map((s, i) => {
          if (group !== null && (s.groupIndex || 1) !== group) return null;
          const score = scores[s.id];
          const cls = passed.has(s.id) ? 'sh-ok' : typeof score === 'number' && mode === 'shadowing' ? 'sh-mid' : '';
          return (
            <button
              key={s.id}
              type="button"
              className={`sh-tile sh-num ${cls} ${i === index ? 'sh-cur' : ''}`}
              aria-label={`Câu ${i + 1}`}
              onClick={() => { onGo(i); onOpenChange(false); }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </>
  );
  if (phone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="sh-sheetbody">{body}</SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sh-dialogbody">{body}</DialogContent>
    </Dialog>
  );
};
