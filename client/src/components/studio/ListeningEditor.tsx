import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Download, FileUp, ImagePlus, Languages, Loader2, Merge, Pause, Play, Plus, Redo2, Repeat, Save, Scissors, Trash2, Undo2, UploadCloud, Video, ZoomIn, ZoomOut,
} from 'lucide-react';
import { studioService, type StudioProject } from '../../services/studio';
import { listeningService } from '../../services/listening';
import type { ListeningCategory } from '../../types';
import { normalizeMediaUrl } from '../../utils/mediaUrl';
import { Timeline } from './Timeline';
import { YouTubeStage } from './YouTubeStage';
import { StudioDialog } from './StudioDialog';
import { useWaveform } from './useWaveform';
import {
  addSegment, deleteSegment, formatTime, mergeWithNext, nextId, publishProblems, resizeSegment, splitSegment, type Segment,
} from './timelineLogic';

const button = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold transition hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50';
const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand-500 disabled:opacity-60';

interface Props {
  project: StudioProject;
  onProjectChange: (project: StudioProject) => void;
}

export const ListeningEditor: React.FC<Props> = ({ project, onProjectChange }) => {
  const readOnly = project.status === 'published';
  const mediaUrl = normalizeMediaUrl(project.mediaUrl);
  const isVideo = project.mediaType === 'video';
  const youtubeId = (project.data.source_video_url || '').match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1] ?? null;
  const duration = project.duration || Math.max(1, ...(project.data.segments ?? []).map((s) => s.end));

  // ---- segments with undo / redo
  const [segments, setSegments] = useState<Segment[]>(project.data.segments ?? []);
  const [past, setPast] = useState<Segment[][]>([]);
  const [future, setFuture] = useState<Segment[][]>([]);
  const dragBase = useRef<Segment[] | null>(null);
  const [saved, setSaved] = useState(JSON.stringify(project.data.segments ?? []));
  const [title, setTitle] = useState(project.title);
  const [savedTitle, setSavedTitle] = useState(project.title);
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  const dirty = JSON.stringify(segments) !== saved || title !== savedTitle;

  const record = useCallback((before: Segment[]) => {
    setPast((p) => [...p.slice(-49), before]);
    setFuture([]);
  }, []);
  const apply = useCallback((next: Segment[]) => {
    if (next === segments) return;
    record(segments);
    setSegments(next);
  }, [record, segments]);
  const undo = () => setPast((p) => {
    if (!p.length) return p;
    setFuture((f) => [...f, segments]);
    setSegments(p[p.length - 1]);
    return p.slice(0, -1);
  });
  const redo = () => setFuture((f) => {
    if (!f.length) return f;
    setPast((p) => [...p, segments]);
    setSegments(f[f.length - 1]);
    return f.slice(0, -1);
  });

  // ---- selection and playback
  const [selectedId, setSelectedId] = useState<string | null>(segments[0]?.id ?? null);
  const selected = segments.find((s) => s.id === selectedId) ?? null;
  const media = useRef<HTMLMediaElement | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [zoom, setZoom] = useState(0);        // pixels per second; 0 = not chosen yet, fitted to the screen below
  const frame = useRef<HTMLDivElement>(null);
  const range = useRef<{ start: number; end: number } | null>(null);
  const { peaks, loading: waveLoading } = useWaveform(mediaUrl);
  useEffect(() => {
    if (zoom !== 0) return;
    const width = frame.current?.clientWidth ?? 800;
    setZoom(Math.min(100, Math.max(20, Math.floor((width - 8) / duration))));
  }, [zoom, duration]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const el = media.current;
      if (el) {
        setTime(el.currentTime);
        const r = range.current;
        if (r && !el.paused && el.currentTime >= r.end) {
          if (loop) el.currentTime = r.start;
          else { el.pause(); el.currentTime = r.end; }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [loop]);

  const seek = (t: number) => { if (media.current) media.current.currentTime = t; setTime(t); };
  const togglePlay = () => {
    const el = media.current;
    if (!el) return;
    range.current = null;
    if (el.paused) void el.play(); else el.pause();
  };
  const playSegment = (seg: Segment) => {
    const el = media.current;
    if (!el) return;
    range.current = { start: seg.start, end: seg.end };
    el.currentTime = seg.start;
    void el.play();
  };

  // ---- edits
  const patch = (id: string, change: Partial<Segment>) => apply(segments.map((s) => (s.id === id ? { ...s, ...change } : s)));
  const split = () => {
    const target = segments.find((s) => time > s.start && time < s.end);
    if (!target) return setNotice('Đặt thanh đỏ vào giữa một câu rồi mới cắt được.');
    const next = splitSegment(segments, target.id, time);
    if (next === segments) return setNotice('Vị trí cắt quá gần mép câu.');
    apply(next);
    setSelectedId(target.id);
  };
  const merge = () => selected && apply(mergeWithNext(segments, selected.id));
  const remove = () => {
    if (!selected) return;
    const i = segments.findIndex((s) => s.id === selected.id);
    apply(deleteSegment(segments, selected.id));
    setSelectedId(segments[i + 1]?.id ?? segments[i - 1]?.id ?? null);
  };
  const add = () => {
    const next = addSegment(segments, time, duration);
    if (next === segments) return setNotice('Không còn chỗ trống tại vị trí này.');
    apply(next);
    setSelectedId(next.find((s) => !segments.some((o) => o.id === s.id))?.id ?? null);
  };
  const nudge = (seg: Segment, edge: 'start' | 'end', delta: number) =>
    apply(resizeSegment(segments, seg.id, edge, (edge === 'start' ? seg.start : seg.end) + delta, duration));

  // ---- keyboard shortcuts (not while typing)
  const [notice, setNotice] = useState('');
  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => undefined);
  shortcuts.current = (event) => {
    const target = event.target as HTMLElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); return; }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
    if (readOnly) return;
    if (event.code === 'Space') { event.preventDefault(); togglePlay(); }
    else if (event.key.toLowerCase() === 's') split();
    else if (event.key === 'Delete' || event.key === 'Backspace') remove();
  };
  useEffect(() => {
    const handler = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ---- saving, translating, Word
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const save = async (): Promise<boolean> => {
    setBusy('save');
    setError('');
    try {
      const result = await studioService.save(project.id, { segments }, title);
      setSaved(JSON.stringify(result.data.segments ?? []));
      setSavedTitle(result.title);
      onProjectChange(result);
      setNotice('Đã lưu.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được.');
      return false;
    } finally {
      setBusy('');
    }
  };

  const translate = async (ids: string[]) => {
    setBusy('translate');
    setError('');
    try {
      if (dirty && !(await save())) return;
      const result = await studioService.enrich(project.id, ids);
      const fresh = result.data.segments ?? [];
      setSegments((current) => current.map((s) => {
        const updated = fresh.find((f) => f.id === s.id);
        return updated && (ids.length === 0 || ids.includes(s.id)) ? { ...s, translation: updated.translation, words: updated.words } : s;
      }));
      setSaved(JSON.stringify(fresh));
      setNotice(result.failedBatches ? 'Một số câu chưa dịch được, hãy thử lại.' : 'Đã dịch xong.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không dịch được.');
    } finally {
      setBusy('');
    }
  };

  const importInput = useRef<HTMLInputElement>(null);
  const importWord = async (file: File) => {
    setBusy('import');
    setError('');
    try {
      const { segments: rows } = await studioService.parseDocx('listening', file);
      const next: Segment[] = rows.map((row, i) => {
        const old = segments[i];
        const start = row.start ?? old?.start ?? 0;
        const end = row.end ?? old?.end ?? start + 2;
        return { id: old?.id ?? `w${i + 1}`, start, end: end > start ? end : start + 2, text: row.text, translation: row.translation, words: row.words };
      });
      apply([...next].sort((a, b) => a.start - b.start).map((s, i, all) => ({ ...s, id: all.findIndex((x) => x.id === s.id) === i ? s.id : nextId(all) })));
      setNotice(`Đã nhập ${rows.length} câu từ Word. Bấm Lưu để giữ lại, hoặc Hoàn tác để bỏ.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không nhập được tệp Word.');
    } finally {
      setBusy('');
    }
  };

  // ---- publishing
  const [publishing, setPublishing] = useState(false);
  const [categories, setCategories] = useState<ListeningCategory[]>([]);
  const [form, setForm] = useState({ categoryId: '', title: project.title, part: project.data.settings?.part ?? 'Part 3', difficulty: project.data.settings?.difficulty ?? 'medium' });
  const problems = useMemo(() => publishProblems(segments), [segments]);
  useEffect(() => {
    listeningService.getCategories().then((list) => {
      const real = list.filter((c) => c.id !== 'all');
      setCategories(real);
      setForm((f) => ({ ...f, categoryId: f.categoryId || real[0]?.id || '' }));
    }).catch(() => undefined);
  }, []);
  const publish = async () => {
    setBusy('publish');
    setError('');
    try {
      if (dirty && !(await save())) return;
      await studioService.publish(project.id, { category_id: form.categoryId, title: form.title, part: form.part, difficulty: form.difficulty });
      setPublishing(false);
      onProjectChange(await studioService.get(project.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xuất bản được.');
    } finally {
      setBusy('');
    }
  };

  const missingTranslations = segments.filter((s) => s.text.trim() && !s.translation.trim()).map((s) => s.id);

  return (
    <div className="space-y-5">
      {project.data.source_video_url && (
        <p className="rounded-lg border border-border bg-surface-subtle px-3 py-2 text-xs text-content-muted">
          Video YouTube sẽ được giữ lại cho người học:{' '}
          <a href={project.data.source_video_url} target="_blank" rel="noreferrer" className="font-bold text-primary underline">{project.data.source_video_url}</a>
          . Sửa nội dung hoặc thời gian của một câu sẽ xóa mốc thời gian từng từ của câu đó.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/admin/studio" className={button}><ArrowLeft className="size-4" /> Danh sách</Link>
        <input aria-label="Tên bài" value={title} onChange={(e) => setTitle(e.target.value)} disabled={readOnly} className={`${field} max-w-md font-bold`} />
        <span className={`text-xs font-bold ${dirty ? 'text-amber-600' : 'text-content-muted'}`}>{readOnly ? 'Đã xuất bản' : dirty ? 'Chưa lưu' : 'Đã lưu'}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className={button} onClick={undo} disabled={!past.length || readOnly} aria-label="Hoàn tác"><Undo2 className="size-4" /></button>
          <button type="button" className={button} onClick={redo} disabled={!future.length || readOnly} aria-label="Làm lại"><Redo2 className="size-4" /></button>
          <button type="button" className={button} onClick={() => studioService.downloadDocx(project.id, title).catch((e) => setError(e.message))}><Download className="size-4" /> Xuất Word</button>
          <button type="button" className={button} disabled={readOnly || busy !== ''} onClick={() => importInput.current?.click()}><FileUp className="size-4" /> Nhập Word</button>
          <input ref={importInput} type="file" accept=".docx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importWord(f); }} />
          <button type="button" className={button} onClick={() => void save()} disabled={!dirty || readOnly || busy !== ''}>
            {busy === 'save' ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Lưu
          </button>
          <button type="button" className={primary} onClick={() => setPublishing(true)} disabled={readOnly || busy !== ''}><UploadCloud className="size-4" /> Xuất bản</button>
        </div>
      </div>

      {readOnly && (
        <p className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
          Bài này đã xuất bản thành bộ luyện nghe <Link className="font-bold underline" to={`/listening/${project.publishedRef}`}>{project.publishedRef}</Link>. Chỉnh sửa tại đây sẽ không đổi bộ đã xuất bản.
        </p>
      )}
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
      {project.error && !error && <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{project.error}</p>}

      <div className={isVideo || youtubeId ? 'grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : ''}>
        {youtubeId ? (
          <YouTubeStage videoId={youtubeId} mediaRef={media} onPlayingChange={setPlaying} />
        ) : isVideo ? (
          <video ref={(el) => { media.current = el; }} src={mediaUrl} playsInline preload="auto" className="aspect-video w-full rounded-2xl bg-black"
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        ) : (
          <audio ref={(el) => { media.current = el; }} src={mediaUrl} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primary} onClick={togglePlay} aria-label={playing ? 'Tạm dừng' : 'Phát'}>
              {playing ? <Pause className="size-4" /> : <Play className="size-4" />} {playing ? 'Dừng' : 'Phát'}
            </button>
            <span className="min-w-[7.5rem] text-sm font-bold tabular-nums">{formatTime(time)} / {formatTime(duration)}</span>
            <button type="button" className={button} onClick={() => selected && playSegment(selected)} disabled={!selected}>Nghe câu này</button>
            <button type="button" className={`${button} ${loop ? '!border-brand-500 !bg-brand-50 dark:!bg-brand-500/15' : ''}`} onClick={() => setLoop((v) => !v)} aria-pressed={loop}>
              <Repeat className="size-4" /> Lặp câu
            </button>
            <span className="ml-auto flex items-center gap-1">
              <button type="button" className={button} onClick={() => setZoom((z) => Math.max(8, (z || 60) / 1.5))} aria-label="Thu nhỏ"><ZoomOut className="size-4" /></button>
              <button type="button" className={button} onClick={() => setZoom((z) => Math.min(400, (z || 60) * 1.5))} aria-label="Phóng to"><ZoomIn className="size-4" /></button>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={split} disabled={readOnly}><Scissors className="size-4" /> Cắt tại thanh đỏ (S)</button>
            <button type="button" className={button} onClick={merge} disabled={readOnly || !selected}><Merge className="size-4" /> Gộp với câu sau</button>
            <button type="button" className={button} onClick={add} disabled={readOnly}><Plus className="size-4" /> Thêm câu</button>
            <button type="button" className={button} onClick={remove} disabled={readOnly || !selected}><Trash2 className="size-4" /> Xóa câu</button>
          </div>
          {notice && <p role="status" className="text-xs font-semibold text-content-muted">{notice}</p>}
        </div>
      </div>

      <CoverPanel project={project} readOnly={readOnly} isVideo={isVideo} onProjectChange={onProjectChange} onError={setError} />

      <div ref={frame}><Timeline
        duration={duration} segments={segments} selectedId={selectedId} currentTime={time} pxPerSecond={zoom || 60} peaks={peaks}
        following={playing} readOnly={readOnly}
        onSelect={setSelectedId} onSeek={seek} onPreview={setSegments}
        onDragStart={() => { dragBase.current = segments; }}
        onDragEnd={() => { const base = dragBase.current; dragBase.current = null; if (base && JSON.stringify(base) !== JSON.stringify(segmentsRef.current)) record(base); }}
      /></div>
      <p className="text-[11px] text-content-muted">
        {waveLoading ? 'Đang vẽ sóng âm… ' : ''}Kéo cạnh của khối để đổi thời gian, kéo cả khối để dời. Phím: Cách = phát/dừng, S = cắt, Xóa = bỏ câu, Ctrl+Z = hoàn tác, Ctrl+S = lưu.
      </p>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold">Các câu ({segments.length})</h2>
          <button type="button" className={button} disabled={readOnly || busy !== '' || missingTranslations.length === 0} onClick={() => void translate(missingTranslations.slice(0, 12))}>
            {busy === 'translate' ? <Loader2 className="size-4 animate-spin" /> : <Languages className="size-4" />} Dịch các câu còn thiếu ({missingTranslations.length})
          </button>
        </div>
        <ul className="space-y-3">
          {segments.map((seg, index) => (
            <li key={seg.id} id={`seg-${seg.id}`} onClick={() => setSelectedId(seg.id)}
              className={`rounded-2xl border p-4 ${seg.id === selectedId ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-500/5' : 'border-line bg-surface'}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="rounded-md bg-surface-elevated px-2 py-1">Câu {index + 1}</span>
                <span className="tabular-nums text-content-muted">{formatTime(seg.start)} → {formatTime(seg.end)} ({(seg.end - seg.start).toFixed(1)}s)</span>
                <button type="button" className={button} onClick={(e) => { e.stopPropagation(); setSelectedId(seg.id); playSegment(seg); }}><Play className="size-3.5" /> Nghe</button>
                {!readOnly && (
                  <span className="flex items-center gap-1">
                    <button type="button" className={button} onClick={() => nudge(seg, 'start', -0.1)} aria-label="Bắt đầu sớm hơn 0,1 giây">−0,1 đầu</button>
                    <button type="button" className={button} onClick={() => nudge(seg, 'start', 0.1)} aria-label="Bắt đầu muộn hơn 0,1 giây">+0,1 đầu</button>
                    <button type="button" className={button} onClick={() => nudge(seg, 'end', -0.1)} aria-label="Kết thúc sớm hơn 0,1 giây">−0,1 cuối</button>
                    <button type="button" className={button} onClick={() => nudge(seg, 'end', 0.1)} aria-label="Kết thúc muộn hơn 0,1 giây">+0,1 cuối</button>
                  </span>
                )}
                <button type="button" className={`${button} ml-auto`} disabled={readOnly || busy !== '' || !seg.text.trim()} onClick={(e) => { e.stopPropagation(); void translate([seg.id]); }}>
                  <Languages className="size-3.5" /> Dịch lại
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="block text-xs font-bold">Nội dung (tiếng Anh)
                  <textarea className={`${field} mt-1`} rows={2} value={seg.text} disabled={readOnly} onChange={(e) => patch(seg.id, { text: e.target.value })} />
                </label>
                <label className="block text-xs font-bold">Bản dịch
                  <textarea className={`${field} mt-1`} rows={2} value={seg.translation} disabled={readOnly} onChange={(e) => patch(seg.id, { translation: e.target.value })} />
                </label>
              </div>
              <label className="mt-3 block text-xs font-bold">Từ học viên cần điền (cách nhau bằng dấu phẩy)
                <WordsInput value={seg.words} disabled={readOnly} text={seg.text} onCommit={(words) => patch(seg.id, { words })} />
              </label>
            </li>
          ))}
        </ul>
      </section>

      <StudioDialog open={publishing} title="Xuất bản thành bộ luyện nghe" onClose={() => setPublishing(false)}>
        <div className="space-y-4 text-sm">
          {problems.length > 0 ? (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
              <p className="font-bold">Cần hoàn thiện trước khi xuất bản:</p>
              <ul className="mt-1 list-disc pl-5">{problems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}{problems.length > 6 && <li>… và {problems.length - 6} mục khác</li>}</ul>
            </div>
          ) : (
            <p className="text-content-muted">Bộ này sẽ hiện cho học viên ngay sau khi xuất bản.</p>
          )}
          <label className="block font-bold">Tên bộ đề<input className={`${field} mt-1`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label className="block font-bold">Danh mục
            <select className={`${field} mt-1`} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold">Phần thi
              <select className={`${field} mt-1`} value={form.part} onChange={(e) => setForm({ ...form, part: e.target.value })}>
                {['Part 1', 'Part 2', 'Part 3', 'Part 4'].map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label className="block font-bold">Độ khó
              <select className={`${field} mt-1`} value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                <option value="easy">Dễ</option><option value="medium">Vừa</option><option value="hard">Khó</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={button} onClick={() => setPublishing(false)}>Hủy</button>
            <button type="button" className={primary} onClick={() => void publish()} disabled={problems.length > 0 || !form.categoryId || !form.title.trim() || busy !== ''}>
              {busy === 'publish' && <Loader2 className="size-4 animate-spin" />} Xuất bản
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
};

/** Comma-separated words; applied when the field loses focus. Words must appear in the sentence. */
const WordsInput: React.FC<{ value: string[]; text: string; disabled?: boolean; onCommit: (words: string[]) => void }> = ({ value, text, disabled, onCommit }) => {
  const [draft, setDraft] = useState(value.join(', '));
  useEffect(() => setDraft(value.join(', ')), [value]);
  const missing = draft.split(',').map((w) => w.trim()).filter((w) => w && !text.toLowerCase().includes(w.toLowerCase()));
  return (
    <>
      <input className={`${field} mt-1`} value={draft} disabled={disabled} onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onCommit(draft.split(',').map((w) => w.trim()).filter(Boolean).slice(0, 8))} />
      {missing.length > 0 && <span className="mt-1 block text-[11px] font-semibold text-amber-600">Không thấy trong câu: {missing.join(', ')}</span>}
    </>
  );
};

/** Thumbnail of the lesson (shown in the learners' library) and a reminder of how the media will be published. */
const CoverPanel: React.FC<{
  project: StudioProject;
  readOnly: boolean;
  isVideo: boolean;
  onProjectChange: (project: StudioProject) => void;
  onError: (message: string) => void;
}> = ({ project, readOnly, isVideo, onProjectChange, onError }) => {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cover = normalizeMediaUrl(project.coverUrl);
  const youtube = Boolean(project.data.source_video_url);
  const run = async (task: () => Promise<StudioProject>) => {
    setBusy(true);
    onError('');
    try {
      onProjectChange({ ...(await task()), data: { ...project.data } });
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Không đổi được ảnh bìa.');
    } finally {
      setBusy(false);
    }
  };
  const how = youtube ? 'Học viên xem video YouTube kèm phụ đề.' : isVideo ? 'Học viên xem được video của tệp này.' : 'Bài chỉ có âm thanh, ảnh bìa là hình đại diện.';
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-3" aria-label="Ảnh bìa bài luyện nghe" data-testid="cover-panel">
      <span className="relative flex aspect-video w-40 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-elevated text-content-muted">
        {cover ? <img src={cover} alt="Ảnh bìa của bài" className="size-full object-cover" draggable={false} /> : isVideo || youtube ? <Video className="size-6" aria-hidden="true" /> : <ImagePlus className="size-6" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-extrabold">Ảnh bìa</p>
        <p className="text-xs text-content-muted">{cover ? 'Hiện ở thư viện luyện nghe của học viên.' : 'Chưa có ảnh bìa. Bạn có thể tải một ảnh JPG, PNG hoặc WebP (tối đa 4 MB).'} {how}</p>
        {!readOnly && (
          <div className="flex flex-wrap gap-2 pt-1">
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Chọn ảnh bìa" tabIndex={-1}
              onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void run(() => studioService.uploadCover(project.id, file)); }} />
            <button type="button" className={button} disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {cover ? 'Đổi ảnh' : 'Tải ảnh lên'}
            </button>
            {cover && <button type="button" className={button} disabled={busy} onClick={() => void run(() => studioService.removeCover(project.id))}><Trash2 className="size-4" /> Bỏ ảnh</button>}
          </div>
        )}
      </div>
    </section>
  );
};
