import React from 'react';
import { Check, Info } from 'lucide-react';
import type { ListeningSet, ListeningSummary } from '../../../types';
import { SKILL_ICONS } from './ProgressSegments';
import { SKILLS, SKILL_KEYS, segmentRates, skillInfo, type SkillKey } from './libraryLogic';

const PREVIEW: Record<SkillKey, React.ReactNode> = {
  shadowing: (
    <>
      <span className="lv-wv">{[10, 18, 26, 14, 30, 20, 12, 24, 16, 8].map((h, i) => <i key={i} className={i > 5 ? '' : 'y'} style={{ height: h }} />)}</span>
      <span className="lv-mc">{React.createElement(SKILL_ICONS.shadowing, { 'aria-hidden': true })}</span>
    </>
  ),
  dictation: <><span>I’d like to</span><span className="lv-gap" /><span>a</span><span className="lv-gap" /></>,
  choose: <span className="lv-opts"><i /><i className="c" /><i /></span>,
  copy: <span className="lv-ty">Please <u>shedule</u> a<span className="lv-caret" /></span>,
  full: <span className="lv-kr"><span className="lv-a">Good morning,</span> <span className="lv-b">every</span><span>one, and thank…</span></span>,
};

export const countStudied = (sets: ListeningSet[], summary: ListeningSummary | null, key: SkillKey): number =>
  summary?.counts?.[key] ?? sets.filter((s) => segmentRates(s)[SKILL_KEYS.indexOf(key)] > 0).length;

interface Props {
  sets: ListeningSet[];
  summary: ListeningSummary | null;
  skill: SkillKey | null;
  onChange: (skill: SkillKey | null) => void;
}

export const SkillTiles: React.FC<Props> = ({ sets, summary, skill, onChange }) => {
  const active = skill ? skillInfo(skill) : null;
  const ActiveIcon = skill ? SKILL_ICONS[skill] : null;
  return (
    <>
      <div className="lv-skills" id="lv-skills" role="group" aria-label="Kỹ năng luyện tập">
        {SKILLS.map((s) => {
          const Icon = SKILL_ICONS[s.key];
          const n = countStudied(sets, summary, s.key);
          return (
            <button key={s.key} type="button" className="lv-skill" aria-pressed={skill === s.key} data-skill={s.key} onClick={() => onChange(skill === s.key ? null : s.key)}>
              <span className="lv-ck"><Check aria-hidden /></span>
              <span className="lv-pv" aria-hidden="true">{PREVIEW[s.key]}</span>
              <span className="lv-nm"><Icon className="sm" aria-hidden />{s.name}</span>
              <p>{s.desc}</p>
              <span className="lv-st">{n > 0 ? <><b className="lv-num">{n}</b> bài đã luyện</> : 'Chưa luyện bài nào'}</span>
            </button>
          );
        })}
      </div>
      <div className="lv-skill-note" aria-live="polite">
        {active && ActiveIcon ? (
          <>
            <ActiveIcon className="sm" aria-hidden />
            <span>Đang chọn <b>{active.name}</b>. Các thẻ bài bên dưới sẽ mở thẳng vào chế độ này và hiện tiến độ của riêng nó.</span>
            <button type="button" onClick={() => onChange(null)}>Bỏ chọn</button>
          </>
        ) : (
          <><Info className="sm" aria-hidden /><span>Chưa chọn kỹ năng nào. Mỗi bài có đủ 5 cách luyện, bạn có thể đổi ngay trong bài.</span></>
        )}
      </div>
    </>
  );
};
