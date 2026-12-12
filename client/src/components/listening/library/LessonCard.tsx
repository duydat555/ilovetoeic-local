import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Bookmark, Camera, Check, Clock, Eye, FileText, Headphones, List, Mic, Pencil, Play, Video } from 'lucide-react';
import type { ListeningSet } from '../../../types';
import { LessonThumb } from './LessonThumb';
import { ProgressLine, ProgressSegments, primaryAction } from './ProgressSegments';
import {
  LEVEL_LABELS, PART_INFO, formatDuration, hashString, isReviewSet, kindOf, lessonHref, levelOf, noteCountOf, partNumberOf,
  reviewLabel, statusFor, type SkillKey,
} from './libraryLogic';

export const LevelBars: React.FC<{ level: 1 | 2 | 3 }> = ({ level }) => (
  <span className="lv-lvd" aria-hidden="true">{[1, 2, 3].map((i) => <b key={i} className={i <= level ? 'on' : ''} />)}</span>
);
export const LevelTag: React.FC<{ level: 1 | 2 | 3 }> = ({ level }) => (
  <span className="lv-lv"><LevelBars level={level} />{LEVEL_LABELS[level]}</span>
);

const WaveBars: React.FC<{ id: string }> = ({ id }) => {
  const bars = React.useMemo(() => {
    let s = (hashString(id) % 997) * 97 + 13;
    return Array.from({ length: 30 }, (_, i) => {
      s = (s * 9301 + 49297) % 233280;
      const r = s / 233280;
      const env = Math.sin((i / 29) * Math.PI);
      return 14 + Math.round((0.25 + 0.75 * r) * (0.35 + 0.65 * env) * 58);
    });
  }, [id]);
  return (
    <div className="lv-wbars" aria-hidden="true">
      {bars.map((h, i) => <i key={i} className={i % 7 === 3 ? 'y' : ''} style={{ height: `${h}px` }} />)}
    </div>
  );
};

const PhotoPattern: React.FC<{ id: string }> = ({ id }) => {
  const pid = `lvht-${hashString(id)}`;
  return (
    <svg className="lv-bg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id={pid} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.6" height="9" style={{ fill: 'rgb(var(--color-text-faint)/.22)' }} />
        </pattern>
      </defs>
      <rect width="320" height="180" fill={`url(#${pid})`} />
      <rect x="90" y="40" width="140" height="100" rx="12" strokeWidth="2" style={{ fill: 'rgb(var(--color-bg-surface))', stroke: 'rgb(var(--color-text-faint)/.45)' }} />
      <circle cx="196" cy="70" r="9" style={{ fill: 'rgb(var(--color-brand-primary))' }} />
      <path d="M104 128l32-36 24 26 16-16 34 26z" style={{ fill: 'rgb(var(--color-text-faint)/.45)' }} />
    </svg>
  );
};

interface CoverProps { set: ListeningSet; skill: SkillKey | null; small?: boolean }

export const Cover: React.FC<CoverProps> = ({ set, skill, small }) => {
  const kind = kindOf(set);
  const part = partNumberOf(set);
  const status = statusFor(set, skill);
  const dur = formatDuration(set.durationS);
  const tags: React.ReactNode[] = [];
  if (!small) {
    if (status === 'done') tags.push(<span key="d" className="lv-pill g"><Check aria-hidden />Hoàn thành</span>);
    else if (isReviewSet(set)) tags.push(<span key="r" className="lv-pill r">{reviewLabel(set)}</span>);
  }
  const tagRow = tags.length ? <div className="lv-tagrow">{tags}</div> : null;
  const quick = small ? null : (
    <div className="lv-quick" aria-label="Luyện nhanh">
      <Link to={lessonHref(set.id, 'shadowing')}><Mic aria-hidden />Shadowing</Link>
      <Link to={lessonHref(set.id, 'dictation')}><Pencil aria-hidden />Nghe chép</Link>
      <Link to={lessonHref(set.id, 'watch')}><Eye aria-hidden />Chỉ xem</Link>
    </div>
  );
  const sentencesPill = <span className="lv-pill br lv-num">{dur && kind !== 'ets' ? dur : `${set.sentenceCount} câu`}</span>;

  if (kind === 'video') {
    return (
      <div className="lv-cover video">
        <span className="lv-bgwrap"><LessonThumb id={set.id} cover={set.coverImage} /></span>
        <span className="lv-pill y tl"><Video aria-hidden />Video</span>{tagRow}{sentencesPill}
        <span className="lv-ptn"><Play aria-hidden /></span>{quick}
      </div>
    );
  }
  if (kind === 'podcast') {
    return (
      <div className="lv-cover wave">
        <WaveBars id={set.id} />
        <span className="lv-pill ink tl"><Headphones aria-hidden />Podcast</span>{tagRow}{sentencesPill}{quick}
      </div>
    );
  }
  if (part === 1) {
    return (
      <div className="lv-cover photo">
        {set.coverImage ? <span className="lv-bgwrap"><LessonThumb id={set.id} cover={set.coverImage} /></span> : <PhotoPattern id={set.id} />}
        <span className="lv-pill ink tl">Part 1</span>{tagRow}
        <span className="lv-pill br"><Camera aria-hidden />Có ảnh</span>{quick}
      </div>
    );
  }
  return (
    <div className="lv-cover wave">
      <WaveBars id={set.id} />
      <span className="lv-pill ink tl">{part ? `Part ${part}` : set.categoryName || 'Bài nghe'}</span>{tagRow}
      <span className="lv-pill br lv-num">{set.sentenceCount} câu</span>{quick}
    </div>
  );
};

export const eyebrowOf = (set: ListeningSet): { icon: React.ReactNode; text: string } => {
  const kind = kindOf(set);
  const part = partNumberOf(set);
  if (kind === 'ets') return { icon: <BookOpen aria-hidden />, text: `Đề ETS 2026${part ? ` · Part ${part}` : ''}` };
  if (kind === 'video') return { icon: <Video aria-hidden />, text: set.categoryName || 'Video' };
  if (kind === 'podcast') return { icon: <Headphones aria-hidden />, text: set.categoryName || 'Podcast' };
  return { icon: <BookOpen aria-hidden />, text: [set.categoryName, set.part].filter(Boolean).join(' · ') || 'Bài nghe' };
};

interface ItemProps {
  set: ListeningSet;
  index: number;
  skill: SkillKey | null;
  saved: boolean;
  onToggleSave: (id: string) => void;
  onOpenNotes: (set: ListeningSet) => void;
  className?: string;
}

const SaveButton: React.FC<{ set: ListeningSet; saved: boolean; onToggle: (id: string) => void }> = ({ set, saved, onToggle }) => (
  <button type="button" className="lv-icon-btn" aria-pressed={saved} aria-label={saved ? 'Bỏ lưu bài' : 'Lưu bài'} onClick={() => onToggle(set.id)}>
    <Bookmark className="lv-ico" aria-hidden />
  </button>
);

const NoteButton: React.FC<{ set: ListeningSet; onOpen: (set: ListeningSet) => void }> = ({ set, onOpen }) => {
  const c = noteCountOf(set);
  return (
    <button type="button" className="lv-icon-btn lv-nb" aria-label={`Ghi chú${c ? ` (${c})` : ''}`} title="Ghi chú" onClick={() => onOpen(set)}>
      <FileText className="lv-ico" aria-hidden />{c ? <em>{c}</em> : null}
    </button>
  );
};

export const LessonCard: React.FC<ItemProps> = ({ set, index, skill, saved, onToggleSave, onOpenNotes, className = '' }) => {
  const act = primaryAction(set, skill);
  const href = lessonHref(set.id, act.mode);
  const eb = eyebrowOf(set);
  const dur = formatDuration(set.durationS);
  return (
    <article className={`lv-lc ${className}`} style={{ ['--i' as string]: Math.min(index, 11) }} data-set-id={set.id}>
      <Cover set={set} skill={skill} />
      <div className="lv-lb">
        <div className="lv-eb">{eb.icon}<span>{eb.text}</span></div>
        <h3><Link to={href}>{set.title}</Link></h3>
        <div className="lv-meta">
          <span><List aria-hidden />{set.sentenceCount} câu</span>
          {dur ? <span><Clock aria-hidden />{dur}</span> : null}
          <LevelTag level={levelOf(set)} />
        </div>
        <div className="lv-prog"><ProgressSegments set={set} skill={skill} /><ProgressLine set={set} skill={skill} /></div>
      </div>
      <div className="lv-lf">
        <Link to={href} tabIndex={-1} className={`lv-btn ${act.status === 'learning' ? 'primary' : ''}`}>
          {act.Icon ? <act.Icon className="lv-ico sm" aria-hidden /> : null}{act.label}
        </Link>
        <SaveButton set={set} saved={saved} onToggle={onToggleSave} />
        <NoteButton set={set} onOpen={onOpenNotes} />
      </div>
    </article>
  );
};

export const LessonRow: React.FC<ItemProps> = ({ set, index, skill, saved, onToggleSave, onOpenNotes }) => {
  const act = primaryAction(set, skill);
  const href = lessonHref(set.id, act.mode);
  const eb = eyebrowOf(set);
  return (
    <article className="lv-lr" style={{ ['--i' as string]: Math.min(index, 14) }} data-set-id={set.id}>
      <Cover set={set} skill={skill} small />
      <div style={{ minWidth: 0 }}>
        <h3><Link to={href}>{set.title}</Link></h3>
        <div className="lv-meta"><span>{eb.text}</span><span>{set.sentenceCount} câu</span><LevelTag level={levelOf(set)} /></div>
      </div>
      <div className="lv-prog" style={{ padding: 0 }}><ProgressSegments set={set} skill={skill} /><ProgressLine set={set} skill={skill} /></div>
      <div style={{ display: 'flex', gap: 6, position: 'relative', zIndex: 2 }}>
        <Link to={href} tabIndex={-1} className={`lv-btn ${act.status === 'learning' ? 'primary' : ''}`}>{act.label}</Link>
        <SaveButton set={set} saved={saved} onToggle={onToggleSave} />
        <NoteButton set={set} onOpen={onOpenNotes} />
      </div>
    </article>
  );
};

export const LessonMini: React.FC<{ set: ListeningSet; index: number; skill: SkillKey | null }> = ({ set, index, skill }) => {
  const act = primaryAction(set, skill);
  const part = partNumberOf(set);
  const kind = kindOf(set);
  return (
    <Link className="lv-mini" style={{ ['--i' as string]: index }} to={lessonHref(set.id, act.mode)}>
      <div className="lv-meta"><span>{kind === 'ets' && part ? `Part ${part}` : set.categoryName || 'Bài nghe'}</span><span>{set.sentenceCount} câu</span></div>
      <h4>{set.title}</h4>
      <ProgressSegments set={set} skill={skill} />
    </Link>
  );
};

export { PART_INFO };
