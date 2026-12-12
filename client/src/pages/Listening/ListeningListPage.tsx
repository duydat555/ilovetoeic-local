import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Headphones, LayoutGrid, Layers, List, SearchX } from 'lucide-react';
import { listeningService } from '../../services/listening';
import { BoneyardSkeleton } from '../../components/common/BoneyardSkeleton';
import { CoachMarks } from '../../components/onboarding';
import { Hero } from '../../components/listening/library/Hero';
import { SkillTiles } from '../../components/listening/library/SkillTiles';
import { MediaRail, MixRail, PartCards, ReviewRail } from '../../components/listening/library/Rails';
import { FilterBar } from '../../components/listening/library/FilterBar';
import { FilterSheet } from '../../components/listening/library/FilterSheet';
import { NotesSheet } from '../../components/listening/library/NotesSheet';
import { LessonCard, LessonMini, LessonRow, LevelBars } from '../../components/listening/library/LessonCard';
import {
  LEVEL_LABELS, LEVEL_NOTES, applyFilters, buildBoard, buildPartStats, countActiveFilters, defaultViewFilters, mediaRail,
  noteCountOf, readSaved, skillInfo, readStoredSkill, reviewRail, sortSets, sourceCounts, storeSkill, writeSaved,
  type SkillKey, type ViewFilters,
} from '../../components/listening/library/libraryLogic';
import type { ListeningCategory, ListeningSet, ListeningSummary, ListeningTestSummary } from '../../types';

const PAGE_STEP = 12;
const COACH_STEPS = [
  { target: '#lv-resume', title: 'Tiếp tục đúng chỗ đã dừng', body: 'Bài đang học dở nằm ở đây. Bấm là vào lại đúng câu và đúng cách luyện lần trước.' },
  { target: '#lv-skills', title: 'Chọn cách luyện', body: 'Mỗi kỹ năng là một cách học. Chọn một kỹ năng, các bài bên dưới sẽ mở thẳng vào đó.' },
  { target: '#lv-fbar', title: 'Tìm đúng bài', body: 'Gõ để tìm bài (không cần dấu), rồi lọc theo nguồn, Part, độ khó hoặc trạng thái. Nhấn / để tìm nhanh.' },
];
type View = 'grid' | 'list' | 'level';
const VIEWS: Array<{ v: View; label: string; Icon: typeof LayoutGrid }> = [
  { v: 'grid', label: 'Lưới', Icon: LayoutGrid }, { v: 'list', label: 'Danh sách', Icon: List }, { v: 'level', label: 'Theo độ khó', Icon: Layers },
];

const scrollToId = (id: string, block: ScrollLogicalPosition = 'start') => {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block });
};

export const ListeningListPage: React.FC = () => {
  const [sets, setSets] = useState<ListeningSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ListeningSummary | null>(null);
  const [categories, setCategories] = useState<ListeningCategory[]>([]);
  const [tests, setTests] = useState<ListeningTestSummary[]>([]);
  const [filters, setFilters] = useState<ViewFilters>(defaultViewFilters);
  const [skill, setSkill] = useState<SkillKey | null>(readStoredSkill);
  const [view, setView] = useState<View>('grid');
  const [visible, setVisible] = useState(PAGE_STEP);
  const [saved, setSaved] = useState<Set<string>>(() => new Set(readSaved()));
  const [filterOpen, setFilterOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesFocus, setNotesFocus] = useState<{ id: string; title: string } | null>(null);
  const [noteBonus, setNoteBonus] = useState(0);

  const [mixSets, setMixSets] = useState<ListeningSet[]>([]);
  const [mixCounts, setMixCounts] = useState({ video: 0, audio: 0 });
  const [rolling, setRolling] = useState(false);
  const [recentMixIds, setRecentMixIds] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [all, cats, sum] = await Promise.all([
        listeningService.getAllSets(), listeningService.getCategories(), listeningService.getSummary(),
      ]);
      if (!active) return;
      setSets(all);
      setCategories(cats.filter((c) => c.id !== 'all' && c.set_count > 0));
      setSummary(sum);
      setLoading(false);
    })();
    void listeningService.getTestsSummary(2026).then((res) => { if (active && res.success) setTests(res.tests); });
    return () => { active = false; };
  }, []);

  const roll = useCallback(async (excludeCurrent: boolean) => {
    setRolling(true);
    const res = await listeningService.getMixRandom(4, 0.5, excludeCurrent ? recentMixIds : []);
    if (res.success && res.sets.length > 0) {
      setMixSets(res.sets);
      setMixCounts({ video: res.videoCount, audio: res.audioCount });
      setRecentMixIds(res.sets.map((s) => s.id));
    }
    setRolling(false);
  }, [recentMixIds]);
  useEffect(() => { void roll(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // "/" focuses the search box unless the learner is already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.matches('input,textarea,select') || t.isContentEditable)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateFilters = useCallback((next: Partial<ViewFilters>) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setVisible(PAGE_STEP);
  }, []);
  const chooseSkill = useCallback((s: SkillKey | null) => { setSkill(s); storeSkill(s); }, []);
  const toggleSave = useCallback((id: string) => {
    setSaved((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      writeSaved([...next]);
      return next;
    });
  }, []);
  const openNotes = useCallback((s: ListeningSet) => { setNotesFocus({ id: s.id, title: s.title }); setNotesOpen(true); }, []);

  const filtered = useMemo(() => sortSets(applyFilters(sets, filters, skill), filters.sort, skill), [sets, filters, skill]);
  const counts = useMemo(() => sourceCounts(sets), [sets]);
  const partStats = useMemo(() => buildPartStats(sets), [sets]);
  const reviewSets = useMemo(() => reviewRail(sets), [sets]);
  const mediaSets = useMemo(() => mediaRail(sets), [sets]);
  const board = useMemo(() => buildBoard(filtered, skill), [filtered, skill]);
  const totalNotes = useMemo(() => sets.reduce((a, s) => a + noteCountOf(s), 0) + noteBonus, [sets, noteBonus]);
  const filterCount = countActiveFilters(filters) + (filters.query ? 1 : 0);
  const isFiltered = filterCount > 0 || filters.source !== 'all';
  const heading = isFiltered ? 'Kết quả lọc' : 'Tất cả bài học';
  const hasNone = !loading && sets.length === 0;

  const pickPart = (n: number) => {
    const same = filters.source === 'ets' && filters.part === n;
    updateFilters({ source: 'ets', part: same ? 0 : n, test: null });
    scrollToId('lv-browse');
  };
  const clearAll = () => updateFilters({ ...defaultViewFilters, sort: filters.sort });

  return (
    <div className="lv-root text-content">
      <header className="lv-page-h">
        <div>
          <h1>Luyện nghe hôm nay</h1>
          <p>Chọn kỹ năng bạn muốn rèn, hoặc tiếp tục bài đang học dở.</p>
        </div>
        <button type="button" className="lv-btn sm" onClick={() => { setNotesFocus(null); setNotesOpen(true); }} aria-haspopup="dialog" aria-label="Ghi chú của tôi">
          <FileText className="sm" aria-hidden /><span className="lv-d-only">Ghi chú của tôi</span>
          {totalNotes > 0 && <span className="lv-badge">{totalNotes}</span>}
        </button>
      </header>

      <Hero summary={summary} sets={sets} loading={loading} onChangeSkill={() => scrollToId('lv-skills', 'center')} />

      <section className="lv-sec" aria-labelledby="lv-skill-h">
        <div className="lv-sec-h"><div><h2 id="lv-skill-h">Bạn muốn luyện gì?</h2><p>Mỗi kỹ năng là một cách học khác nhau. Chọn một kỹ năng, các bài bên dưới sẽ mở thẳng vào đó.</p></div></div>
        <SkillTiles sets={sets} summary={summary} skill={skill} onChange={chooseSkill} />
      </section>

      <ReviewRail sets={reviewSets} skill={skill} />
      <MediaRail sets={mediaSets} loading={loading} skill={skill} saved={saved} onToggleSave={toggleSave} onOpenNotes={openNotes}
        onSeeAll={() => { updateFilters({ ...defaultViewFilters, source: 'studio' }); scrollToId('lv-browse'); }} />
      <PartCards stats={partStats} active={filters.source === 'ets' ? filters.part : -1} onPick={pickPart} />

      <section className="lv-sec" id="lv-browse" aria-labelledby="lv-all-h" style={{ scrollMarginTop: 8 }}>
        <div className="lv-sec-h" style={{ marginBottom: 0 }}><div><h2 id="lv-all-h">Tất cả bài học</h2></div></div>
        <FilterBar filters={filters} onChange={updateFilters} counts={counts} categories={categories} tests={tests} searchRef={searchRef} onOpenSheet={() => setFilterOpen(true)} />
        <div className="lv-res-h">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800 }}>{loading ? 'Đang tải bài học…' : heading}</h3>
            {!loading && <small className="lv-num">{filtered.length} bài{skill ? ` · đang xem tiến độ ${skill === 'choose' ? 'Chọn đáp án' : ''}` : ''}</small>}
          </div>
          <div className="lv-seg lv-vseg" role="group" aria-label="Kiểu hiển thị">
            {VIEWS.map(({ v, label, Icon }) => (
              <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => { setView(v); setVisible(PAGE_STEP); }}>
                <Icon className="sm" aria-hidden /><span className="lv-d-only">{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div aria-live="polite" id="lv-results">
          {loading ? (
            <div className="lv-grid3">
              {Array.from({ length: 6 }).map((_, i) => <BoneyardSkeleton key={i} name={`library-card-${i}`} height={400} className="rounded-[24px]" />)}
            </div>
          ) : hasNone ? (
            <div className="lv-empty">
              <div className="lv-ic"><Headphones aria-hidden /></div>
              <h3>Chưa có bài luyện nghe nào</h3>
              <p>Thư viện đang được cập nhật. Trong lúc chờ, bạn có thể ôn từ vựng hoặc làm một bài đọc ngắn.</p>
              <div className="lv-acts"><Link className="lv-btn primary" to="/vocabulary">Ôn từ vựng</Link></div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="lv-empty">
              <div className="lv-ic"><SearchX aria-hidden /></div>
              <h3>Không có bài nào khớp</h3>
              <p>Thử bỏ bớt bộ lọc hoặc tìm bằng từ khóa ngắn hơn, ví dụ “Part 2” hay “phỏng vấn”.</p>
              <div className="lv-acts"><button type="button" className="lv-btn primary" onClick={clearAll}>Xóa tất cả bộ lọc</button></div>
            </div>
          ) : view === 'level' ? (
            <div className="lv-board">
              {board.map((col) => (
                <div key={col.level}>
                  <div className="lv-col-h">
                    <div className="lv-t"><h3><LevelBars level={col.level} />{LEVEL_LABELS[col.level]}</h3><span className="lv-tag lv-num">{col.total} bài</span></div>
                    <p>{LEVEL_NOTES[col.level]}</p>
                    <div className="lv-bigbar" role="img" aria-label={`Trung bình ${col.avg}%`}><i style={{ width: `${col.avg}%` }} /></div>
                    <p className="lv-num" style={{ fontSize: 12.5, fontWeight: 600, color: 'rgb(var(--color-text-faint))' }}>Trung bình {col.avg}% · {col.done} bài hoàn thành</p>
                  </div>
                  <div className="lv-stack">
                    {col.items.map((s, i) => <LessonMini key={s.id} set={s} index={i} skill={skill} />)}
                    {col.total > col.items.length && (
                      <button type="button" className="lv-btn" onClick={() => { updateFilters({ level: col.level }); setView('grid'); }}>
                        Xem cả {col.total} bài {LEVEL_LABELS[col.level].toLowerCase()}
                      </button>
                    )}
                    {col.total === 0 && <p style={{ color: 'rgb(var(--color-text-faint))', padding: '8px 4px' }}>Không có bài nào.</p>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {view === 'list' ? (
                <div className="lv-rows">
                  {filtered.slice(0, visible).map((s, i) => (
                    <LessonRow key={s.id} set={s} index={i % PAGE_STEP} skill={skill} saved={saved.has(s.id)} onToggleSave={toggleSave} onOpenNotes={openNotes} />
                  ))}
                </div>
              ) : (
                <div className="lv-grid3" id="lv-grid">
                  {filtered.slice(0, visible).map((s, i) => (
                    <LessonCard key={s.id} set={s} index={i % PAGE_STEP} skill={skill} saved={saved.has(s.id)} onToggleSave={toggleSave} onOpenNotes={openNotes} />
                  ))}
                </div>
              )}
              {filtered.length > visible && (
                <div className="lv-more">
                  <button type="button" className="lv-btn" onClick={() => setVisible((v) => v + PAGE_STEP)}>
                    Xem thêm {Math.min(PAGE_STEP, filtered.length - visible)} bài (còn {filtered.length - visible})
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <MixRail sets={mixSets} counts={mixCounts} rolling={rolling} onRoll={() => void roll(true)} skill={skill} />

      {!loading && sets.length > 0 && <CoachMarks storageKey="listening-library" steps={COACH_STEPS} />}
      <FilterSheet open={filterOpen} onOpenChange={setFilterOpen} filters={filters} onChange={updateFilters} resultCount={filtered.length} categories={categories} tests={tests} />
      <NotesSheet open={notesOpen} onOpenChange={setNotesOpen} sets={sets} focus={notesFocus} onShowAll={() => setNotesFocus(null)} onNoteAdded={() => setNoteBonus((n) => n + 1)} />
    </div>
  );
};

export default ListeningListPage;
