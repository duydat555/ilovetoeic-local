import React, { useState } from 'react';
import { MessageSquare, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { BoneyardSkeleton } from '@/components/common/BoneyardSkeleton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { ConversationSummary } from '@/services/assistant';
import { relativeTime } from './relativeTime';

interface Props {
  items: ConversationSummary[];
  loading: boolean;
  error: string;
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRetry: () => void;
}

export const ConversationList: React.FC<Props> = ({ items, loading, error, activeId, onSelect, onNew, onRename, onDelete, onRetry }) => {
  const [renaming, setRenaming] = useState<ConversationSummary | null>(null);
  const [title, setTitle] = useState('');
  const [deleting, setDeleting] = useState<ConversationSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const openRename = (c: ConversationSummary) => { setRenaming(c); setTitle(c.title); setDialogError(''); };
  const openDelete = (c: ConversationSummary) => { setDeleting(c); setDialogError(''); };

  const submitRename = async () => {
    const next = title.trim();
    if (!renaming || !next || busy) return;
    setBusy(true);
    setDialogError('');
    try { await onRename(renaming.id, next.slice(0, 80)); setRenaming(null); }
    catch { setDialogError('Chưa đổi được tên, hãy thử lại.'); }
    finally { setBusy(false); }
  };

  const submitDelete = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    setDialogError('');
    try { await onDelete(deleting.id); setDeleting(null); }
    catch { setDialogError('Chưa xóa được, hãy thử lại.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="p-3">
        <Button onClick={onNew} variant="outline" className="h-11 w-full justify-start gap-2.5 rounded-2xl bg-surface font-bold">
          <Plus className="size-4" aria-hidden="true" />Cuộc trò chuyện mới
        </Button>
      </div>
      <p className="px-5 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-content-muted">Gần đây</p>
      <nav aria-label="Các cuộc trò chuyện" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {loading ? (
          <div className="space-y-2 px-1" role="status" aria-label="Đang tải danh sách">
            <BoneyardSkeleton variant="row" count={5} height={52} name="assistant-list" />
          </div>
        ) : error ? (
          <div className="px-3 py-4 text-sm text-content-muted">
            <p>{error}</p>
            <button type="button" onClick={onRetry} className="mt-2 font-bold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300">Thử lại</button>
          </div>
        ) : items.length === 0 ? (
          <p className="px-3 py-4 text-sm leading-relaxed text-content-muted">Chưa có cuộc trò chuyện nào. Hãy đặt câu hỏi đầu tiên của bạn.</p>
        ) : (
          <ul className="space-y-0.5">
            {items.map((c) => {
              const active = c.id === activeId;
              return (
                <li key={c.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelect(c.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 pr-10 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'bg-brand-50 text-content dark:bg-brand-500/10' : 'hover:bg-surface-elevated',
                    )}
                  >
                    <MessageSquare className={cn('mt-0.5 size-4 shrink-0', active ? 'text-brand-700 dark:text-brand-300' : 'text-content-muted')} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className={cn('block truncate text-sm', active ? 'font-extrabold' : 'font-semibold')}>{c.title || 'Cuộc trò chuyện'}</span>
                      <span className="block text-[11px] font-semibold text-content-muted">{relativeTime(c.updatedAt)}</span>
                    </span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Tùy chọn cho ${c.title}`}
                        className="absolute right-1.5 top-2 grid size-8 place-items-center rounded-lg text-content-muted transition hover:bg-surface hover:text-content focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:opacity-0 md:group-hover:opacity-100 data-[state=open]:opacity-100"
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => openRename(c)}><Pencil className="size-4" />Đổi tên</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => openDelete(c)} className="text-rose-600 focus:text-rose-600 dark:text-rose-400"><Trash2 className="size-4" />Xóa</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <Dialog open={!!renaming} onOpenChange={(o) => { if (!o && !busy) setRenaming(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Đổi tên cuộc trò chuyện</DialogTitle>
            <DialogDescription>Đặt một tên dễ nhớ để tìm lại sau này.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); void submitRename(); }} className="space-y-3">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} autoFocus aria-label="Tên cuộc trò chuyện" />
            {dialogError && <p role="alert" className="text-sm font-semibold text-rose-600 dark:text-rose-400">{dialogError}</p>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setRenaming(null)} disabled={busy}>Hủy</Button>
              <Button type="submit" disabled={busy || !title.trim()}>Lưu</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => { if (!o && !busy) setDeleting(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xóa cuộc trò chuyện?</DialogTitle>
            <DialogDescription>“{deleting?.title}” sẽ bị xóa vĩnh viễn và không thể khôi phục.</DialogDescription>
          </DialogHeader>
          {dialogError && <p role="alert" className="text-sm font-semibold text-rose-600 dark:text-rose-400">{dialogError}</p>}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={busy}>Hủy</Button>
            <Button variant="destructive" onClick={() => void submitDelete()} disabled={busy}>Xóa</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
