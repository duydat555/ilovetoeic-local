import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { ActivityKey, ScheduleSession, SessionInput } from '@/services/schedule';
import { ACTIVITY_OPTIONS, activityLabel } from './scheduleMeta';
import { overlaps, toIsoDate } from './weekLogic';

const MINUTE_OPTIONS = [15, 20, 30, 45, 60, 90, 120];

interface Props {
  open: boolean;
  /** Existing session when editing, otherwise null. */
  editing: ScheduleSession | null;
  defaultDate: string;
  weekSessions: ScheduleSession[];
  onClose: () => void;
  onSubmit: (input: SessionInput, editingId: number | null) => Promise<void>;
}

interface FormState {
  date: string;
  startTime: string;
  minutes: number;
  activity: ActivityKey;
  part: string;
  level: string;
  title: string;
  note: string;
}

const emptyForm = (date: string): FormState => ({
  date, startTime: '19:00', minutes: 30, activity: 'practice_level', part: '', level: '', title: '', note: '',
});

export const SessionFormDialog: React.FC<Props> = ({ open, editing, defaultDate, weekSessions, onClose, onSubmit }) => {
  const [form, setForm] = useState<FormState>(emptyForm(defaultDate));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setServerError('');
    setForm(editing ? {
      date: editing.date, startTime: editing.startTime, minutes: editing.minutes, activity: editing.activity,
      part: editing.part ? String(editing.part) : '', level: editing.level ? String(editing.level) : '',
      title: editing.title, note: editing.note,
    } : emptyForm(defaultDate));
  }, [open, editing, defaultDate]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const needsLevel = form.activity === 'practice_level';

  const clash = useMemo(() => {
    if (!form.date || !form.startTime) return null;
    const probe = { date: form.date, startTime: form.startTime, minutes: form.minutes };
    return weekSessions.find((s) => s.id !== editing?.id && overlaps(s, probe)) ?? null;
  }, [form.date, form.startTime, form.minutes, weekSessions, editing]);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) next.date = 'Hãy chọn ngày học.';
    else if (!editing && form.date < toIsoDate(new Date())) next.date = 'Không thể xếp lịch vào ngày đã qua.';
    if (!/^\d{2}:\d{2}$/.test(form.startTime)) next.startTime = 'Hãy chọn giờ bắt đầu.';
    else if (form.startTime < '05:00' || form.startTime > '23:30') next.startTime = 'Giờ bắt đầu phải từ 05:00 đến 23:30.';
    if (!Number.isFinite(form.minutes) || form.minutes < 10 || form.minutes > 180) next.minutes = 'Thời lượng từ 10 đến 180 phút.';
    if (needsLevel && !form.part) next.part = 'Hãy chọn Part.';
    if (needsLevel && !form.level) next.level = 'Hãy chọn Level.';
    if (!form.title.trim()) next.title = 'Hãy nhập tên buổi học.';
    else if (form.title.length > 120) next.title = 'Tên buổi học tối đa 120 ký tự.';
    if (form.note.length > 500) next.note = 'Ghi chú tối đa 500 ký tự.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError('');
    try {
      await onSubmit({
        date: form.date, startTime: form.startTime, minutes: form.minutes, activity: form.activity,
        part: needsLevel ? Number(form.part) : null, level: needsLevel ? Number(form.level) : null,
        title: form.title.trim(), note: form.note.trim(),
      }, editing?.id ?? null);
    } catch (e) {
      setServerError(e instanceof Error ? e.message : 'Không lưu được buổi học.');
    } finally {
      setSaving(false);
    }
  };

  const err = (key: string) => errors[key] ? <p className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400" role="alert">{errors[key]}</p> : null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Sửa buổi học' : 'Thêm buổi học'}</DialogTitle>
          <DialogDescription>Chọn thời gian và nội dung bạn muốn học.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="sch-date">Ngày</Label>
              <Input id="sch-date" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
              {err('date')}
            </div>
            <div>
              <Label htmlFor="sch-time">Giờ bắt đầu</Label>
              <Input id="sch-time" type="time" value={form.startTime} onChange={(e) => set('startTime', e.target.value)} />
              {err('startTime')}
            </div>
            <div>
              <Label htmlFor="sch-min">Thời lượng</Label>
              <Select value={String(form.minutes)} onValueChange={(v) => set('minutes', Number(v))}>
                <SelectTrigger id="sch-min"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[...new Set([...MINUTE_OPTIONS, form.minutes])].sort((a, b) => a - b).map((m) => (
                    <SelectItem key={m} value={String(m)}>{m} phút</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {err('minutes')}
            </div>
          </div>
          <div>
            <Label htmlFor="sch-activity">Hoạt động</Label>
            <Select value={form.activity} onValueChange={(v) => set('activity', v as ActivityKey)}>
              <SelectTrigger id="sch-activity"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ACTIVITY_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {needsLevel && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="sch-part">Part</Label>
                <Select value={form.part} onValueChange={(v) => {
                  set('part', v);
                  if (!form.title.trim() && form.level) set('title', `Luyện Part ${v} - Level ${form.level}`);
                }}>
                  <SelectTrigger id="sch-part"><SelectValue placeholder="Chọn Part" /></SelectTrigger>
                  <SelectContent>{[1, 2, 3, 4, 5, 6, 7].map((p) => <SelectItem key={p} value={String(p)}>Part {p}</SelectItem>)}</SelectContent>
                </Select>
                {err('part')}
              </div>
              <div>
                <Label htmlFor="sch-level">Level</Label>
                <Select value={form.level} onValueChange={(v) => {
                  set('level', v);
                  if (!form.title.trim() && form.part) set('title', `Luyện Part ${form.part} - Level ${v}`);
                }}>
                  <SelectTrigger id="sch-level"><SelectValue placeholder="Chọn Level" /></SelectTrigger>
                  <SelectContent>{[1, 2, 3, 4, 5].map((l) => <SelectItem key={l} value={String(l)}>Level {l}</SelectItem>)}</SelectContent>
                </Select>
                {err('level')}
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="sch-title">Tên buổi học</Label>
            <Input id="sch-title" value={form.title} maxLength={140} placeholder={`Ví dụ: ${activityLabel(form.activity)}`} onChange={(e) => set('title', e.target.value)} />
            {err('title')}
          </div>
          <div>
            <Label htmlFor="sch-note">Ghi chú (không bắt buộc)</Label>
            <Textarea id="sch-note" rows={3} value={form.note} onChange={(e) => set('note', e.target.value)} />
            {err('note')}
          </div>
          {clash && (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" role="status">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              Giờ này trùng với buổi “{clash.title}”. Bạn vẫn có thể lưu, nhưng hệ thống có thể từ chối nếu hai buổi trùng giờ.
            </p>
          )}
          {serverError && <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300" role="alert">{serverError}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Hủy</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm buổi học'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
