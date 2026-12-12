import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Loader2, Plus } from 'lucide-react';
import { listeningService } from '../../../services/listening';
import type { ListeningNote, ListeningSet } from '../../../types';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../ui/sheet';
import { lessonHref, noteCountOf } from './libraryLogic';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sets: ListeningSet[];
  /** When set, the sheet shows (and lets the learner add to) the notes of this lesson only. */
  focus: { id: string; title: string } | null;
  onShowAll: () => void;
  onNoteAdded: (setId: string) => void;
}

interface Row extends ListeningNote { setId: string; setTitle: string }

const useIsMobile = () => {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches);
  useEffect(() => {
    const q = window.matchMedia('(max-width: 700px)');
    const on = () => setM(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return m;
};

const dateLabel = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('vi-VN');
};

export const NotesSheet: React.FC<Props> = ({ open, onOpenChange, sets, focus, onShowAll, onNoteAdded }) => {
  const mobile = useIsMobile();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [word, setWord] = useState('');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    const targets = focus
      ? [{ id: focus.id, title: focus.title }]
      : sets.filter((s) => noteCountOf(s) > 0).slice(0, 20).map((s) => ({ id: s.id, title: s.title }));
    void Promise.all(targets.map(async (t) => (await listeningService.getNotes(t.id)).map((n) => ({ ...n, setId: t.id, setTitle: t.title })))).then((lists) => {
      if (!active) return;
      setRows(lists.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
      setLoading(false);
    });
    return () => { active = false; };
  }, [open, focus, sets]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!focus || !word.trim() || !text.trim() || saving) return;
    setSaving(true);
    setError('');
    const saved = await listeningService.saveNote(focus.id, { word: word.trim(), note: text.trim() });
    if (saved) {
      setRows((prev) => [{ ...saved, setId: focus.id, setTitle: focus.title }, ...prev]);
      setWord(''); setText('');
      onNoteAdded(focus.id);
    } else {
      setError('Chưa lưu được ghi chú. Bạn kiểm tra lại mạng rồi thử lại nhé.');
    }
    setSaving(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={mobile ? 'bottom' : 'right'} className={mobile ? 'h-[86dvh] max-h-[86dvh]' : 'sm:max-w-[440px]'} aria-describedby="lv-notes-d">
        <div className="lv-root lv-inner" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ paddingRight: 32 }}>
            <SheetTitle className="text-xl font-extrabold tracking-tight">{focus ? 'Ghi chú của bài' : 'Ghi chú của tôi'}</SheetTitle>
            <SheetDescription id="lv-notes-d" className="mt-0.5 text-[13.5px] text-content-muted">
              {focus ? focus.title : 'Từ vựng và lưu ý bạn đã ghi khi học. Bấm để mở đúng bài.'}
            </SheetDescription>
          </div>

          {focus && (
            <form onSubmit={submit} className="rounded-2xl bg-surface-elevated p-3.5">
              <div className="grid gap-2">
                <input value={word} onChange={(e) => setWord(e.target.value)} required placeholder="Từ hoặc cụm từ tiếng Anh"
                  className="h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-accent" aria-label="Từ hoặc cụm từ" />
                <input value={text} onChange={(e) => setText(e.target.value)} required placeholder="Nghĩa hoặc điều cần nhớ"
                  className="h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-accent" aria-label="Nghĩa hoặc ghi chú" />
              </div>
              {error && <p className="mt-2 text-xs font-bold text-negative">{error}</p>}
              <div className="mt-3 flex items-center justify-between gap-2">
                <button type="button" className="lv-link" onClick={onShowAll}>Xem tất cả ghi chú</button>
                <button type="submit" disabled={saving || !word.trim() || !text.trim()} className="lv-btn sm primary disabled:opacity-40">
                  {saving ? <Loader2 className="sm animate-spin" aria-hidden /> : <Plus className="sm" aria-hidden />}Lưu ghi chú
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-content-muted"><Loader2 className="size-4 animate-spin" aria-hidden />Đang tải ghi chú…</div>
          ) : rows.length === 0 ? (
            <div className="lv-empty" style={{ padding: '40px 16px' }}>
              <div className="lv-ic"><FileText aria-hidden /></div>
              <h3>Chưa có ghi chú</h3>
              <p>Khi học, bấm biểu tượng ghi chú để lưu lại từ vựng hoặc điều cần nhớ.</p>
            </div>
          ) : (
            rows.map((n, i) => (
              <Link key={`${n.setId}-${n.id || i}`} to={lessonHref(n.setId, 'dictation')} className="lv-note" onClick={() => onOpenChange(false)}>
                <small><span>{n.setTitle}</span><span>{dateLabel(n.createdAt)}</span></small>
                <span className="lv-note-s">{n.word}</span>
                <p>{n.note}</p>
              </Link>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
