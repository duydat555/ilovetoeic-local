import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Flame, Mic, Play, Video } from 'lucide-react';
import type { ListeningSet, ListeningSummary } from '../../../types';
import { BoneyardSkeleton } from '../../common/BoneyardSkeleton';
import { LessonThumb } from './LessonThumb';
import { ProgressSegments } from './ProgressSegments';
import {
  MODE_LABELS, agoLabel, buildResume, goalFraction, lessonHref, rateFor, starterSet, weekdayLabel,
} from './libraryLogic';

interface Props {
  summary: ListeningSummary | null;
  sets: ListeningSet[];
  loading: boolean;
  onChangeSkill: () => void;
}

const RING = 289;

export const Hero: React.FC<Props> = ({ summary, sets, loading, onChangeSkill }) => {
  const resume = buildResume(summary?.resume, sets);
  const resumeSet = resume ? sets.find((s) => s.id === resume.setId) ?? null : null;
  const starter = !resume ? starterSet(sets) : null;
  const goal = summary?.dailyGoal ?? 20;
  const done = summary?.todayDone ?? 0;
  const frac = goalFraction(done, goal);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(frac)));
    return () => cancelAnimationFrame(id);
  }, [frac]);

  if (loading) {
    return (
      <section className="lv-hero" aria-label="Tiếp tục và mục tiêu hôm nay">
        <BoneyardSkeleton name="lv-hero-resume" height={300} className="rounded-[28px]" />
        <BoneyardSkeleton name="lv-hero-goal" height={300} className="rounded-[28px]" />
      </section>
    );
  }

  const remaining = Math.max(0, goal - done);
  const streak = summary?.streakDays ?? 0;
  const week = summary?.week?.length ? summary.week : [];
  const todayDone = week.length ? week[week.length - 1].done : done > 0;
  const modeName = resume ? MODE_LABELS[resume.mode] || 'Shadowing' : '';
  const resumeHref = resume ? lessonHref(resume.setId, resume.mode) : '';
  const overall = resumeSet ? rateFor(resumeSet, null) : 0;
  const ago = resume ? agoLabel(resume.lastStudiedAt) : '';

  return (
    <section className="lv-hero" id="lv-hero" aria-label="Tiếp tục và mục tiêu hôm nay">
      <div className="lv-hc" id="lv-resume">
        {resume ? (
          <>
            <div className="lv-hc-l">
              <span className="lv-eyebrow">Tiếp tục bài đang học</span>
              <h2>{resume.title}</h2>
              <div className="lv-sub">
                <Mic className="sm" aria-hidden /><b>{modeName}</b><span>·</span>
                <span className="lv-num">câu {resume.sentenceNumber}/{resume.total}</span>
                {ago ? <><span>·</span><span>{ago}</span></> : null}
              </div>
              {resumeSet && (
                <div style={{ marginTop: 20, maxWidth: 340 }}>
                  <ProgressSegments set={resumeSet} skill={null} />
                  <div className="lv-sp5-l"><b className="lv-num" style={{ color: '#fff' }}>{overall}%</b> <span>toàn bài, mỗi đoạn là một chế độ</span></div>
                </div>
              )}
              <div className="lv-hc-acts">
                <Link to={resumeHref} className="lv-btn primary xl"><Play className="sm fill" aria-hidden />Tiếp tục {modeName}</Link>
                <button type="button" className="lv-btn onink xl" onClick={onChangeSkill}>Đổi cách luyện</button>
              </div>
            </div>
            <Link to={resumeHref} className="lv-hc-th" aria-label="Mở bài đang học">
              <span className="lv-bgwrap" style={{ transition: 'none' }}><LessonThumb id={resume.setId} cover={resume.coverImage || undefined} /></span>
              <span className="lv-pb"><Play aria-hidden /></span>
              {resume.hasVideo && <span className="lv-pill y bl"><Video aria-hidden />Video</span>}
            </Link>
          </>
        ) : (
          <>
            <div className="lv-hc-l">
              <span className="lv-eyebrow">Bắt đầu từ đây</span>
              <h2>{starter ? `Bài đầu tiên cho bạn: ${starter.title}` : 'Chọn một kỹ năng để bắt đầu luyện nghe'}</h2>
              <div className="lv-sub"><span>Câu ngắn, nói chậm, hợp để làm quen.</span></div>
              <div className="lv-hc-acts">
                {starter && <Link to={lessonHref(starter.id, 'shadowing')} className="lv-btn primary xl">Bắt đầu Shadowing</Link>}
                <button type="button" className="lv-btn onink xl" onClick={onChangeSkill}>Chọn cách luyện</button>
              </div>
            </div>
            {starter && (
              <div className="lv-hc-th" style={{ pointerEvents: 'none' }}>
                <span className="lv-bgwrap"><LessonThumb id={starter.id} cover={starter.coverImage || undefined} /></span>
              </div>
            )}
          </>
        )}
      </div>

      <div className="lv-hg lv-card" id="lv-goal">
        <div className="lv-hg-top">
          <div className="lv-goal-ring" role="img" aria-label={`${done} trên ${goal} câu hôm nay`}>
            <svg viewBox="0 0 104 104" aria-hidden="true">
              <circle className="lv-bg" cx="52" cy="52" r="46" />
              <circle className="lv-fg" cx="52" cy="52" r="46" style={{ strokeDashoffset: RING * (1 - shown) }} />
            </svg>
            <div className="lv-mid"><b className="lv-num">{done}</b><span>/ {goal} câu</span></div>
          </div>
          <div>
            <h3>{remaining > 0 ? `Còn ${remaining} câu nữa là đạt mục tiêu hôm nay` : 'Bạn đã đạt mục tiêu hôm nay'}</h3>
            <p>{remaining > 0 ? `Khoảng ${Math.max(1, Math.round(remaining * 0.8))} phút luyện nữa là xong.` : 'Học thêm nếu bạn còn hứng nhé.'}</p>
          </div>
        </div>
        <div className="lv-hg-sep" />
        <div className="lv-streak">
          <span className="lv-fl"><Flame aria-hidden /></span>
          <div>
            <b className="lv-num">{streak > 0 ? `${streak} ngày liên tiếp` : 'Chưa có chuỗi ngày'}</b>
            <small>{streak <= 0 ? 'Học hôm nay để bắt đầu chuỗi' : todayDone ? 'Hôm nay bạn đã học rồi' : `Học nốt hôm nay để lên ${streak + 1} ngày`}</small>
          </div>
          {week.length > 0 && (
            <div className="lv-week" aria-label="7 ngày gần nhất">
              {week.map((d, i) => {
                const isToday = i === week.length - 1;
                return (
                  <span key={d.date} className={`${isToday ? 'lv-today' : ''} ${d.done ? 'lv-on' : ''}`}>
                    <i>{d.done ? <Check aria-hidden /> : null}</i>{weekdayLabel(d.date)}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
