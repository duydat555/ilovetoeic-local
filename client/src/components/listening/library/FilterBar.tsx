import React from 'react';
import { ChevronDown, Search, SlidersHorizontal, X } from 'lucide-react';
import type { ListeningCategory, ListeningTestSummary } from '../../../types';
import { LevelBars } from './LessonCard';
import {
  LEVEL_LABELS, PART_INFO, countActiveFilters,
  type LibraryLevel, type SortKey, type SourceFilter, type StatusFilter, type ViewFilters,
} from './libraryLogic';

export const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'suggested', label: 'Gợi ý cho bạn' }, { value: 'recent', label: 'Học gần đây' },
  { value: 'difficulty', label: 'Độ khó tăng dần' }, { value: 'progress', label: 'Tiến độ cao trước' }, { value: 'title', label: 'Tên A-Z' },
];
export const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' }, { value: 'new', label: 'Chưa học' }, { value: 'learning', label: 'Đang học' },
  { value: 'done', label: 'Hoàn thành' }, { value: 'review', label: 'Cần ôn' },
];
const SOURCE_OPTIONS: Array<{ value: SourceFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' }, { value: 'ets', label: 'Đề ETS' }, { value: 'video', label: 'Video' }, { value: 'podcast', label: 'Podcast' },
];
const LEVELS: LibraryLevel[] = ['all', 1, 2, 3];

type Change = (next: Partial<ViewFilters>) => void;

export const Chip: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button type="button" className="lv-chip" aria-pressed={on} onClick={onClick}>{children}</button>
);

export const LevelSeg: React.FC<{ value: LibraryLevel; onChange: (v: LibraryLevel) => void; grid?: boolean }> = ({ value, onChange, grid }) => (
  <div className="lv-seg lv-diffseg" role="group" aria-label="Độ khó" style={grid ? { display: 'grid', width: '100%', gridTemplateColumns: 'repeat(4,1fr)' } : undefined}>
    {LEVELS.map((n) => (
      <button key={String(n)} type="button" aria-pressed={value === n} onClick={() => onChange(n)}>
        {n !== 'all' && <LevelBars level={n} />}{n === 'all' ? 'Mọi mức' : LEVEL_LABELS[n]}
      </button>
    ))}
  </div>
);

export const PartChips: React.FC<{ value: number; onChange: (n: number) => void; short?: boolean }> = ({ value, onChange, short }) => (
  <div className="lv-chips" role="group" aria-label="Part">
    {[0, 1, 2, 3, 4].map((n) => (
      <Chip key={n} on={value === n} onClick={() => onChange(n)}>
        {n === 0 ? 'Mọi Part' : short ? `Part ${n}` : `${n} · ${PART_INFO[n - 1].name}`}
      </Chip>
    ))}
  </div>
);

export const TestChips: React.FC<{ value: number | null; onChange: (n: number | null) => void; summary: ListeningTestSummary[] }> = ({ value, onChange, summary }) => (
  <div className="lv-chips" role="group" aria-label="Đề ETS 2026" id="lv-tests">
    <Chip on={value === null} onClick={() => onChange(null)}>Mọi đề</Chip>
    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
      const sum = summary.find((t) => t.testNumber === n);
      return (
        <Chip key={n} on={value === n} onClick={() => onChange(n)}>
          Test {n}{sum && sum.completionRate > 0 ? <span className="lv-n lv-num">{Math.round(sum.completionRate)}%</span> : null}
        </Chip>
      );
    })}
  </div>
);

interface Props {
  filters: ViewFilters;
  onChange: Change;
  counts: Record<SourceFilter, number>;
  categories: ListeningCategory[];
  tests: ListeningTestSummary[];
  searchRef: React.RefObject<HTMLInputElement>;
  onOpenSheet: () => void;
}

export const FilterBar: React.FC<Props> = ({ filters, onChange, counts, categories, tests, searchRef, onOpenSheet }) => {
  const showPart = filters.source === 'ets' || filters.part > 0;
  const n = countActiveFilters(filters);
  const chips = SOURCE_OPTIONS.map((c) => (
    <button key={c.value} type="button" className="lv-chip" aria-pressed={filters.source === c.value}
      onClick={() => onChange({ source: c.value, ...(c.value !== 'ets' ? { part: 0, test: null } : {}) })}>
      {c.label} <span className="lv-n lv-num">{counts[c.value]}</span>
    </button>
  ));
  const active: Array<{ k: string; label: string; clear: Partial<ViewFilters> }> = [];
  if (filters.source === 'studio') active.push({ k: 'src', label: 'Video & podcast', clear: { source: 'all' } });
  if (filters.query) active.push({ k: 'q', label: `Từ khóa: ${filters.query}`, clear: { query: '' } });
  if (filters.part) active.push({ k: 'part', label: `Part ${filters.part}`, clear: { part: 0 } });
  if (filters.test !== null) active.push({ k: 'test', label: `Test ${filters.test}`, clear: { test: null } });
  if (filters.level !== 'all') active.push({ k: 'lv', label: `Độ khó: ${LEVEL_LABELS[filters.level as 1 | 2 | 3]}`, clear: { level: 'all' } });
  if (filters.status !== 'all') active.push({ k: 'st', label: STATUS_OPTIONS.find((s) => s.value === filters.status)?.label ?? '', clear: { status: 'all' } });
  if (filters.category !== 'all') active.push({ k: 'cat', label: categories.find((c) => c.id === filters.category)?.name ?? 'Chủ đề', clear: { category: 'all' } });

  return (
    <div className="lv-fbar" id="lv-fbar">
      <div className="lv-fr">
        <label className="lv-search">
          <Search className="sm" aria-hidden />
          <input
            ref={searchRef} type="search" value={filters.query} onChange={(e) => onChange({ query: e.target.value })}
            placeholder="Tìm bài, ví dụ: Part 3, phỏng vấn" aria-label="Tìm bài học" autoComplete="off"
          />
          <kbd className="lv-d-only">/</kbd>
        </label>
        <div className="lv-chips lv-src-chips lv-d-only" role="group" aria-label="Nguồn bài">{chips}</div>
        <button type="button" className="lv-btn lv-m-only" style={{ minHeight: 44, flex: 'none', position: 'relative' }} onClick={onOpenSheet} aria-haspopup="dialog">
          <SlidersHorizontal className="sm" aria-hidden />Lọc{n > 0 && <span className="lv-badge">{n}</span>}
        </button>
        <label className="lv-sel lv-d-only">
          <span>Xếp theo</span>
          <select value={filters.sort} onChange={(e) => onChange({ sort: e.target.value as SortKey })} aria-label="Sắp xếp">
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <ChevronDown className="sm" aria-hidden />
        </label>
      </div>
      <div className="lv-chips lv-m-only" role="group" aria-label="Nguồn bài">{chips}</div>
      <div className="lv-fr2 lv-d-only">
        {showPart && <div className="lv-fg"><span className="lv-lbl">Part</span><PartChips value={filters.part} onChange={(part) => onChange({ part })} /></div>}
        {showPart && <div className="lv-fg"><span className="lv-lbl">Đề</span><TestChips value={filters.test} onChange={(test) => onChange({ test })} summary={tests} /></div>}
        <div className="lv-fg"><span className="lv-lbl">Độ khó</span><LevelSeg value={filters.level} onChange={(level) => onChange({ level })} /></div>
        <div className="lv-fg">
          <span className="lv-lbl">Trạng thái</span>
          <div className="lv-chips" role="group" aria-label="Trạng thái học">
            {STATUS_OPTIONS.map((s) => <Chip key={s.value} on={filters.status === s.value} onClick={() => onChange({ status: s.value })}>{s.label}</Chip>)}
          </div>
        </div>
        {categories.length > 0 && (
          <label className="lv-sel">
            <span>Chủ đề</span>
            <select value={filters.category} onChange={(e) => onChange({ category: e.target.value })} aria-label="Chủ đề">
              <option value="all">Tất cả</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <ChevronDown className="sm" aria-hidden />
          </label>
        )}
      </div>
      <div className="lv-active" aria-live="polite">
        {active.map((a) => (
          <span key={a.k} className="lv-pillx">{a.label}<button type="button" aria-label={`Bỏ lọc ${a.label}`} onClick={() => onChange(a.clear)}><X aria-hidden /></button></span>
        ))}
        {active.length > 1 && (
          <button type="button" className="lv-link" onClick={() => onChange({ query: '', part: 0, test: null, level: 'all', status: 'all', category: 'all' })}>Xóa tất cả</button>
        )}
      </div>
    </div>
  );
};
