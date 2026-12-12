import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RotateCw, Shuffle, Video } from 'lucide-react';
import type { ListeningSet } from '../../../types';
import { BoneyardSkeleton } from '../../common/BoneyardSkeleton';
import { LessonCard, LevelTag } from './LessonCard';
import { primaryAction } from './ProgressSegments';
import {
  daysAgo, kindOf, lessonHref, levelOf, noteCountOf, partNumberOf, reviewLabel, type PartStat, type SkillKey,
} from './libraryLogic';

export const RailShell: React.FC<{
  id: string; title: string; subtitle: string; extra?: React.ReactNode; children: React.ReactNode; hidden?: boolean; railId: string;
}> = ({ id, title, subtitle, extra, children, hidden, railId }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const update = useCallback(() => {
    const r = ref.current;
    if (!r) return;
    const next = { start: r.scrollLeft < 4, end: r.scrollLeft + r.clientWidth >= r.scrollWidth - 4 };
    setEdge((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [update, children]);
  if (hidden) return null;
  const go = (dir: number) => {
    const r = ref.current;
    if (!r) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    r.scrollBy({ left: dir * r.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
  };
  return (
    <section className="lv-sec" id={id} aria-labelledby={`${id}-h`}>
      <div className="lv-sec-h">
        <div><h2 id={`${id}-h`}>{title}</h2><p>{subtitle}</p></div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {extra}
          <div className="lv-rail-btns lv-d-only">
            <button type="button" className="lv-icon-btn" aria-label="Trước" disabled={edge.start} onClick={() => go(-1)}><ChevronLeft aria-hidden /></button>
            <button type="button" className="lv-icon-btn" aria-label="Sau" disabled={edge.end} onClick={() => go(1)}><ChevronRight aria-hidden /></button>
          </div>
        </div>
      </div>
      <div className="lv-rail" id={railId} ref={ref} onScroll={update} tabIndex={-1}>{children}</div>
    </section>
  );
};

export const ReviewRail: React.FC<{ sets: ListeningSet[]; skill: SkillKey | null }> = ({ sets }) => (
  <RailShell id="lv-review" railId="lv-rail-review" title="Ôn lại" subtitle="Những bài còn câu yếu, đã vài ngày chưa chạm vào." hidden={sets.length === 0}>
    {sets.map((s) => {
      const part = partNumberOf(s);
      const d = daysAgo(s.lastStudiedAt);
      const weak = s.weakCount ?? 0;
      return (
        <Link key={s.id} className="lv-rv" to={lessonHref(s.id, 'shadowing')} aria-label={`${s.title}. ${reviewLabel(s)}. Ôn ngay`}>
          <div className="lv-rv-h">
            <span className="lv-cnt">{weak > 0 ? <><b className="lv-num">{weak}</b><span>câu yếu</span></> : <span>Cần ôn</span>}</span>
            <div style={{ minWidth: 0 }}>
              <div className="lv-meta" style={{ marginBottom: 3 }}><span>{kindOf(s) === 'ets' && part ? `Part ${part}` : s.categoryName || 'Bài nghe'}</span></div>
              <h3>{s.title}</h3>
            </div>
          </div>
          <div className="lv-go2">
            <span>{d !== null ? `Luyện lần cuối ${d} ngày trước` : 'Đã lâu chưa luyện'}</span>
            <span className="lv-btn sm primary" style={{ pointerEvents: 'none' }}>Ôn ngay</span>
          </div>
        </Link>
      );
    })}
  </RailShell>
);

interface ItemHandlers {
  skill: SkillKey | null;
  saved: Set<string>;
  onToggleSave: (id: string) => void;
  onOpenNotes: (set: ListeningSet) => void;
}

export const MediaRail: React.FC<ItemHandlers & { sets: ListeningSet[]; loading: boolean; onSeeAll: () => void }> = ({
  sets, loading, onSeeAll, skill, saved, onToggleSave, onOpenNotes,
}) => (
  <RailShell
    id="lv-media" railId="lv-rail-video" title="Từ video & podcast"
    subtitle="Bài do giáo viên dựng từ video, podcast thật. Nghe giọng tự nhiên, nhiều ngữ cảnh."
    hidden={!loading && sets.length === 0}
    extra={<a className="lv-link lv-d-only" href="#lv-browse" onClick={(e) => { e.preventDefault(); onSeeAll(); }}>Xem tất cả</a>}
  >
    {loading
      ? Array.from({ length: 3 }).map((_, i) => <BoneyardSkeleton key={i} name={`lv-media-${i}`} height={340} className="lv-vcard2 rounded-[24px]" />)
      : sets.map((s, i) => (
        <LessonCard key={s.id} set={s} index={i} skill={skill} saved={saved.has(s.id)} onToggleSave={onToggleSave} onOpenNotes={onOpenNotes} className="lv-vcard2" />
      ))}
  </RailShell>
);

export const PartCards: React.FC<{ stats: PartStat[]; active: number; onPick: (n: number) => void }> = ({ stats, active, onPick }) => (
  <section className="lv-sec" aria-labelledby="lv-ets-h">
    <div className="lv-sec-h"><div><h2 id="lv-ets-h">Đề ETS 2026 theo Part</h2><p>Luyện nghe đúng dạng đề thi, từng Part một.</p></div></div>
    <div className="lv-parts" id="lv-parts">
      {stats.map((p) => (
        <button key={p.n} type="button" className="lv-part" data-part={p.n} aria-pressed={active === p.n} onClick={() => onPick(p.n)}>
          <span className="lv-no">{p.n}</span>
          <h3>Part {p.n}: {p.name}</h3>
          <p>{p.desc}</p>
          <div className="lv-bar" role="img" aria-label={`${p.avg}%`}><i style={{ width: `${p.avg}%` }} /></div>
          <div className="lv-ct"><span className="lv-num">{p.started}/{p.total} bài đã luyện</span><LevelTag level={p.level} /></div>
        </button>
      ))}
    </div>
  </section>
);

export const MixRail: React.FC<{
  sets: ListeningSet[]; counts: { video: number; audio: number }; rolling: boolean; onRoll: () => void; skill: SkillKey | null;
}> = ({ sets, counts, rolling, onRoll, skill }) => {
  if (sets.length === 0 && !rolling) return null;
  return (
    <section className="lv-sec" id="lv-mix" aria-labelledby="lv-mix-h">
      <div className="lv-sec-h">
        <div>
          <h2 id="lv-mix-h">Bộ bài ngẫu nhiên</h2>
          <p>{counts.video} bài có video · {counts.audio} bài chỉ có âm thanh. Thử một bộ bất ngờ cho đỡ nhàm.</p>
        </div>
        <button type="button" className="lv-btn sm" onClick={onRoll} disabled={rolling}>
          <RotateCw className={`sm ${rolling ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden />Đổi bộ khác
        </button>
      </div>
      <div className="lv-mixgrid">
        {sets.map((s) => {
          const act = primaryAction(s as never, skill);
          return (
            <Link key={s.id} to={lessonHref(s.id, act.mode)} className="lv-mini">
              <div className="lv-meta">
                <span>{partNumberOf(s) ? `Part ${partNumberOf(s)}` : s.categoryName || (kindOf(s) === 'podcast' ? 'Podcast' : 'Bài nghe')}</span>
                {s.hasVideo ? <span><Video aria-hidden />Có video</span> : null}
                <span>{s.sentenceCount} câu</span>
              </div>
              <h4>{s.title}</h4>
              <div className="lv-meta"><LevelTag level={levelOf(s)} />{noteCountOf(s) ? <span>{noteCountOf(s)} ghi chú</span> : null}<span style={{ marginLeft: 'auto', color: 'rgb(var(--color-brand-strong))', fontWeight: 700 }}><Shuffle aria-hidden />Luyện ngay</span></div>
            </Link>
          );
        })}
      </div>
    </section>
  );
};
