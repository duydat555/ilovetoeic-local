import React from 'react';
import type { ListeningCategory, ListeningTestSummary } from '../../../types';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../ui/sheet';
import { Chip, LevelSeg, PartChips, SORT_OPTIONS, STATUS_OPTIONS, TestChips } from './FilterBar';
import { defaultViewFilters, type ViewFilters } from './libraryLogic';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: ViewFilters;
  onChange: (next: Partial<ViewFilters>) => void;
  resultCount: number;
  categories: ListeningCategory[];
  tests: ListeningTestSummary[];
}

export const FilterSheet: React.FC<Props> = ({ open, onOpenChange, filters, onChange, resultCount, categories, tests }) => {
  const showPart = filters.source === 'ets' || filters.part > 0;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="pb-[calc(20px+env(safe-area-inset-bottom))]" aria-describedby="lv-fs-d">
        <div className="lv-root lv-inner">
        <SheetTitle className="text-lg font-extrabold">Bộ lọc</SheetTitle>
        <SheetDescription id="lv-fs-d" className="sr-only">Lọc và sắp xếp danh sách bài học</SheetDescription>
        <div className="lv-sheet-body">
          <div className="lv-grp-t" style={{ marginTop: 0 }}>Xếp theo</div>
          <div className="lv-wrapchips">
            {SORT_OPTIONS.map((o) => <Chip key={o.value} on={filters.sort === o.value} onClick={() => onChange({ sort: o.value })}>{o.label}</Chip>)}
          </div>
          {showPart && (<><div className="lv-grp-t">Part</div><div className="lv-wrapchips"><PartChips short value={filters.part} onChange={(part) => onChange({ part })} /></div></>)}
          {showPart && (<><div className="lv-grp-t">Đề</div><div className="lv-wrapchips"><TestChips value={filters.test} onChange={(test) => onChange({ test })} summary={tests} /></div></>)}
          <div className="lv-grp-t">Độ khó</div>
          <LevelSeg grid value={filters.level} onChange={(level) => onChange({ level })} />
          <div className="lv-grp-t">Trạng thái</div>
          <div className="lv-wrapchips">
            {STATUS_OPTIONS.map((s) => <Chip key={s.value} on={filters.status === s.value} onClick={() => onChange({ status: s.value })}>{s.label}</Chip>)}
          </div>
          {categories.length > 0 && (
            <>
              <div className="lv-grp-t">Chủ đề</div>
              <div className="lv-wrapchips">
                <Chip on={filters.category === 'all'} onClick={() => onChange({ category: 'all' })}>Tất cả</Chip>
                {categories.map((c) => <Chip key={c.id} on={filters.category === c.id} onClick={() => onChange({ category: c.id })}>{c.name}</Chip>)}
              </div>
            </>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
          <button type="button" className="lv-btn" style={{ flex: 1 }} onClick={() => onChange({ ...defaultViewFilters, source: 'all', sort: filters.sort })}>Xóa lọc</button>
          <button type="button" className="lv-btn primary" style={{ flex: 1 }} onClick={() => onOpenChange(false)}>Xem {resultCount} bài</button>
        </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
