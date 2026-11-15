import React, { useState } from 'react';
import { ArrowRight, Check, Pencil, RotateCcw, SkipForward, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { ScheduleSession, SessionStatus } from '@/services/schedule';
import { colorFor } from './scheduleMeta';
import { dayMonth, formatTime, minutesToText, sessionEnd, weekdayName } from './weekLogic';

interface Props {
  session: ScheduleSession | null;
  onClose: () => void;
  onStart: (session: ScheduleSession) => void;
  onStatus: (session: ScheduleSession, status: SessionStatus) => void;
  onEdit: (session: ScheduleSession) => void;
  onDelete: (session: ScheduleSession) => Promise<void>;
}

export const SessionDetailDialog: React.FC<Props> = ({ session, onClose, onStart, onStatus, onEdit, onDelete }) => {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const close = () => { setConfirming(false); onClose(); };

  return (
    <Dialog open={!!session} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-w-md">
        {session && !confirming && (
          <>
            <DialogHeader>
              <DialogTitle className="break-words pr-6">{session.title}</DialogTitle>
              <DialogDescription>
                {weekdayName(session.date)}, {dayMonth(session.date)} · {formatTime(session.startTime)} – {sessionEnd(session.startTime, session.minutes)} ({minutesToText(session.minutes)})
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-1.5">
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', colorFor(session.activity))}>{session.activityLabel}</span>
              {session.part && session.level ? (
                <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-bold text-content-muted">Part {session.part} · Level {session.level}</span>
              ) : null}
              {session.status === 'done' && <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">Đã học</span>}
              {session.status === 'skipped' && <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-bold text-content-muted">Đã bỏ qua</span>}
              {session.autoCompleted && <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-bold text-content-muted">Tự ghi nhận</span>}
            </div>
            {session.note && <p className="whitespace-pre-wrap break-words rounded-xl bg-surface-elevated p-3 text-sm text-content-muted">{session.note}</p>}
            <div className="flex flex-wrap gap-2">
              {session.status === 'planned' && session.link && (
                <Button onClick={() => onStart(session)}><ArrowRight />Bắt đầu học</Button>
              )}
              {session.status === 'planned' && (
                <>
                  <Button variant="outline" onClick={() => onStatus(session, 'done')}><Check />Đã học</Button>
                  <Button variant="outline" onClick={() => onStatus(session, 'skipped')}><SkipForward />Bỏ qua</Button>
                </>
              )}
              {session.status !== 'planned' && (
                <Button variant="outline" onClick={() => onStatus(session, 'planned')}><RotateCcw />Hoàn tác</Button>
              )}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="ghost" className="text-red-600 hover:text-red-700 dark:text-red-400" onClick={() => setConfirming(true)}><Trash2 />Xóa</Button>
              <Button variant="secondary" onClick={() => onEdit(session)}><Pencil />Sửa</Button>
            </DialogFooter>
          </>
        )}
        {session && confirming && (
          <>
            <DialogHeader>
              <DialogTitle>Xóa buổi học này?</DialogTitle>
              <DialogDescription>Buổi “{session.title}” sẽ bị xóa khỏi thời khóa biểu.</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setConfirming(false)} disabled={deleting}>Giữ lại</Button>
              <Button
                variant="destructive"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try { await onDelete(session); } finally { setDeleting(false); close(); }
                }}
              >
                {deleting ? 'Đang xóa…' : 'Xóa buổi học'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
