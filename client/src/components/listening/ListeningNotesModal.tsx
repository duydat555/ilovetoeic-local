import React, { useEffect, useState } from 'react';
import { BookMarked, Loader2, Plus } from 'lucide-react';
import { listeningService } from '../../services/listening';
import { useLanguage } from '../../context/LanguageContext';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../ui/sheet';
import { useIsPhone } from './shadowing/parts';
import type { ListeningNote } from '../../types';

interface ListeningNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  setId: string;
  setTitle: string;
  currentSentenceId?: string;
  prefillWord?: string;
}

/** Vocabulary notes of a set: a dialog on desktop and a bottom sheet on phones (both animate in and out). */
export const ListeningNotesModal: React.FC<ListeningNotesModalProps> = ({
  isOpen,
  onClose,
  setId,
  setTitle,
  currentSentenceId,
  prefillWord = '',
}) => {
  const { t, language } = useLanguage();
  const phone = useIsPhone();
  const [notes, setNotes] = useState<ListeningNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [word, setWord] = useState(prefillWord);
  const [noteText, setNoteText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (prefillWord) setWord(prefillWord);
  }, [prefillWord]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    void listeningService.getNotes(setId).then((items) => {
      if (active) {
        setNotes(items);
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [isOpen, setId]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || !noteText.trim() || saving) return;
    setSaving(true);
    setError('');

    const saved = await listeningService.saveNote(setId, {
      sentenceId: currentSentenceId,
      word: word.trim(),
      note: noteText.trim(),
    });

    if (saved) {
      setNotes((prev) => [...prev, saved]);
      setWord('');
      setNoteText('');
    } else {
      setError(
        language === 'en'
          ? 'Failed to save note. Please check network connection.'
          : 'Không thể lưu ghi chú. Vui lòng kiểm tra lại kết nối mạng.'
      );
    }
    setSaving(false);
  };

  const Title = phone ? SheetTitle : DialogTitle;
  const Desc = phone ? SheetDescription : DialogDescription;
  const content = (
    <>
        <div className="flex items-center gap-2.5">
          <div className="grid size-10 place-items-center rounded-2xl bg-accent/15 text-accent-strong">
            <BookMarked className="size-5" />
          </div>
          <div className="min-w-0 pr-8">
            <Title className="truncate text-base font-extrabold text-content">
              {language === 'en' ? 'Vocabulary & Phrase Notes' : 'Ghi chú từ vựng & Cụm từ'}
            </Title>
            <Desc className="truncate text-xs font-semibold text-content-muted">{setTitle}</Desc>
          </div>
        </div>

        {/* Add note form */}
        <form onSubmit={handleAddNote} className="mt-4 rounded-2xl border border-line bg-surface-elevated/40 p-3 sm:p-4">
          <h3 className="text-xs font-extrabold text-content">
            {language === 'en' ? 'Add new word or memo' : 'Thêm từ mới hoặc lưu ý'}
          </h3>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              placeholder={language === 'en' ? 'English word / phrase...' : 'Từ / Cụm từ tiếng Anh...'}
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-content outline-none focus:border-accent"
              required
            />
            <input
              type="text"
              placeholder={language === 'en' ? 'Meaning or memo note...' : 'Nghĩa hoặc ghi chú nhớ...'}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-content outline-none focus:border-accent"
              required
            />
          </div>
          {error && <p className="mt-2 text-xs font-bold text-negative">{error}</p>}
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={saving || !word.trim() || !noteText.trim()}
              className="btn-primary gap-1.5 px-3 py-1.5 text-xs disabled:opacity-40"
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              <span>{language === 'en' ? 'Save Note' : 'Lưu ghi chú'}</span>
            </button>
          </div>
        </form>

        {/* Notes list */}
        <div className="mt-4 flex-1 overflow-y-auto pr-1" data-testid="notes-list">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-xs font-semibold text-content-muted">
              <Loader2 className="mr-2 size-4 animate-spin" /> {language === 'en' ? 'Loading notes...' : 'Đang tải danh sách ghi chú...'}
            </div>
          ) : notes.length === 0 ? (
            <div className="py-8 text-center text-xs font-semibold text-content-muted">
              {language === 'en'
                ? 'No notes for this set yet. You can add words to remember above!'
                : 'Chưa có ghi chú nào cho bộ đề này. Bạn có thể thêm từ vựng cần nhớ ở trên!'}
            </div>
          ) : (
            <div className="space-y-2">
              {notes.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className="flex items-start justify-between rounded-xl border border-line bg-surface p-3 transition hover:bg-surface-hover/60"
                >
                  <div>
                    <span className="text-xs font-extrabold text-accent-strong">{item.word}</span>
                    <p className="mt-0.5 text-xs font-medium text-content">{item.note}</p>
                  </div>
                  <span className="text-[10px] font-medium text-content-muted">
                    {new Date(item.createdAt).toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 border-t border-line pt-3 flex justify-end">
          <button type="button" onClick={onClose} className="btn-secondary px-4 py-2 text-xs">
            {t('common.close')}
          </button>
        </div>
    </>
  );
  const onOpenChange = (open: boolean) => { if (!open) onClose(); };

  return phone ? (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[88dvh]" data-testid="notes-sheet">{content}</SheetContent>
    </Sheet>
  ) : (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="notes-dialog">{content}</DialogContent>
    </Dialog>
  );
};
