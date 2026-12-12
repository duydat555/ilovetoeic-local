import React from 'react';
import { type LucideIcon, RotateCcw, Mic, Pencil, ListChecks, Keyboard, Headphones } from 'lucide-react';
import {
  SKILLS, kindOf, lessonMode, recommendedSkill, rateFor, segmentRates, skillInfo, statusFor,
  type SkillKey, type V2SetLike,
} from './libraryLogic';

export const SKILL_ICONS: Record<SkillKey, LucideIcon> = {
  shadowing: Mic, dictation: Pencil, choose: ListChecks, copy: Keyboard, full: Headphones,
};

/** 5 segments, one per skill. Full = green, partial = yellow; with a skill chosen the others fade. */
export const ProgressSegments: React.FC<{ set: V2SetLike; skill: SkillKey | null }> = ({ set, skill }) => {
  const rates = segmentRates(set);
  return (
    <div
      className={`lv-sp5 ${skill ? 'focus' : ''}`}
      role="img"
      aria-label={`Tiến độ từng chế độ: ${SKILLS.map((s, i) => `${s.short} ${rates[i]}%`).join(', ')}`}
    >
      {SKILLS.map((s, i) => (
        <i key={s.key} className={`${rates[i] >= 100 ? 'full' : ''} ${skill === s.key ? 'f' : ''}`} title={`${s.name}: ${rates[i]}%`}>
          <b style={{ width: `${rates[i]}%` }} />
        </i>
      ))}
    </div>
  );
};

export const ProgressLine: React.FC<{ set: V2SetLike; skill: SkillKey | null }> = ({ set, skill }) => {
  if (skill) {
    const v = rateFor(set, skill);
    return <div className="lv-sp5-l"><b>{skillInfo(skill).short}</b> {v === 0 ? 'chưa bắt đầu' : `${v}%`}</div>;
  }
  const rates = segmentRates(set);
  const started = SKILLS.map((s, i) => ({ s, v: rates[i] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 2);
  if (started.length === 0) {
    const rec = skillInfo(recommendedSkill(set));
    const Icon = SKILL_ICONS[rec.key];
    return <div className="lv-sp5-l"><span className="lv-rec"><Icon className="lv-ico" aria-hidden />Gợi ý bắt đầu: {rec.short}</span></div>;
  }
  return (
    <div className="lv-sp5-l">
      {started.map((x, i) => (
        <React.Fragment key={x.s.key}>{i > 0 && <span>·</span>}<span><b>{x.s.short}</b> {x.v}%</span></React.Fragment>
      ))}
    </div>
  );
};

/** Primary button label + target for a card. */
export const primaryAction = (set: V2SetLike, skill: SkillKey | null) => {
  const st = statusFor(set, skill);
  const suffix = skill ? ` · ${skillInfo(skill).short}` : '';
  return {
    status: st,
    mode: lessonMode(set, skill),
    label: `${st === 'new' ? 'Bắt đầu' : st === 'done' ? 'Học lại' : 'Tiếp tục'}${suffix}`,
    Icon: st === 'done' ? RotateCcw : null,
  };
};
export { kindOf };
