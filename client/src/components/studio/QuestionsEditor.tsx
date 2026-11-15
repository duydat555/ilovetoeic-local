import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, FileUp, Loader2, Plus, Save, Trash2, UploadCloud } from 'lucide-react';
import { studioService, type StudioProject, type StudioQuestion } from '../../services/studio';
import { StudioDialog } from './StudioDialog';

const button = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold transition hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50';
const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand-500 disabled:opacity-60';
const LETTERS = ['A', 'B', 'C', 'D'] as const;

const blank = (id: string): StudioQuestion => ({ id, question: '', options: { A: '', B: '', C: '', D: '' }, answer: '', explanation: '' });

export const problemsOf = (q: StudioQuestion): string[] => {
  const out: string[] = [];
  if (!q.question.includes('___')) out.push('thiếu chỗ trống ___');
  if (LETTERS.some((l) => !q.options[l].trim())) out.push('thiếu đáp án');
  else if (new Set(LETTERS.map((l) => q.options[l].trim().toLowerCase())).size < 4) out.push('có đáp án trùng nhau');
  if (!q.answer) out.push('chưa chọn đáp án đúng');
  return out;
};

interface Props {
  project: StudioProject;
  onProjectChange: (project: StudioProject) => void;
}

export const QuestionsEditor: React.FC<Props> = ({ project, onProjectChange }) => {
  const readOnly = project.status === 'published';
  const [questions, setQuestions] = useState<StudioQuestion[]>(project.data.questions ?? []);
  const [saved, setSaved] = useState(JSON.stringify(project.data.questions ?? []));
  const [title, setTitle] = useState(project.title);
  const [savedTitle, setSavedTitle] = useState(project.title);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [name, setName] = useState(project.title);
  const [visible, setVisible] = useState(true);
  const importInput = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(questions) !== saved || title !== savedTitle;
  const allProblems = useMemo(() => questions.flatMap((q, i) => problemsOf(q).map((p) => `Câu ${i + 1}: ${p}.`)), [questions]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patch = (id: string, change: Partial<StudioQuestion>) => setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...change } : q)));
  const nextId = (list: StudioQuestion[]) => { let n = list.length + 1; while (list.some((q) => q.id === `q${n}`)) n += 1; return `q${n}`; };

  const save = async (): Promise<boolean> => {
    setBusy('save');
    setError('');
    try {
      const result = await studioService.save(project.id, { questions }, title);
      setSaved(JSON.stringify(result.data.questions ?? []));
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

  const importWord = async (file: File) => {
    setBusy('import');
    setError('');
    try {
      const { questions: parsed } = await studioService.parseDocx('questions', file);
      setQuestions((current) => {
        const merged = [...current];
        parsed.forEach((q) => merged.push({ ...q, id: nextId(merged), options: { A: q.options.A ?? '', B: q.options.B ?? '', C: q.options.C ?? '', D: q.options.D ?? '' } }));
        return merged;
      });
      setNotice(`Đã thêm ${parsed.length} câu từ Word vào cuối danh sách. Bấm Lưu để giữ lại.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không nhập được tệp Word.');
    } finally {
      setBusy('');
    }
  };

  const publish = async () => {
    setBusy('publish');
    setError('');
    try {
      if (dirty && !(await save())) return;
      await studioService.publish(project.id, { name, visible });
      setPublishing(false);
      onProjectChange(await studioService.get(project.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xuất bản được.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/admin/studio" className={button}><ArrowLeft className="size-4" /> Danh sách</Link>
        <input aria-label="Tên bộ câu hỏi" value={title} onChange={(e) => setTitle(e.target.value)} disabled={readOnly} className={`${field} max-w-md font-bold`} />
        <span className={`text-xs font-bold ${dirty ? 'text-amber-600' : 'text-content-muted'}`}>{readOnly ? 'Đã xuất bản' : dirty ? 'Chưa lưu' : 'Đã lưu'}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => studioService.downloadDocx(project.id, title).catch((e) => setError(e.message))}><Download className="size-4" /> Xuất Word</button>
          <button type="button" className={button} disabled={readOnly || busy !== ''} onClick={() => importInput.current?.click()}><FileUp className="size-4" /> Nhập Word</button>
          <input ref={importInput} type="file" accept=".docx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importWord(f); }} />
          <button type="button" className={button} onClick={() => void save()} disabled={!dirty || readOnly || busy !== ''}>
            {busy === 'save' ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Lưu
          </button>
          <button type="button" className={primary} onClick={() => setPublishing(true)} disabled={readOnly || busy !== ''}><UploadCloud className="size-4" /> Xuất bản</button>
        </div>
      </div>

      {readOnly && <p className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">Bộ câu hỏi này đã được xuất bản thành đề {project.publishedRef}.</p>}
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
      {notice && !error && <p role="status" className="text-xs font-semibold text-content-muted">{notice}</p>}
      {(project.data.discarded ?? 0) > 0 && (
        <p className="text-xs text-content-muted">AI đã tự loại {project.data.discarded} câu có đáp án chưa chắc chắn khi kiểm tra chéo. Vẫn nên đọc lại từng câu trước khi xuất bản.</p>
      )}

      <ol className="space-y-4">
        {questions.map((q, index) => {
          const problems = problemsOf(q);
          return (
            <li key={q.id} className={`rounded-2xl border p-4 ${problems.length ? 'border-amber-400' : 'border-line'} bg-surface`}>
              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold">
                <span className="rounded-md bg-surface-elevated px-2 py-1">Câu {index + 1}</span>
                {problems.length > 0 && <span className="text-amber-600">{problems.join('; ')}</span>}
                {!readOnly && (
                  <button type="button" className={button} onClick={() => setQuestions((qs) => qs.filter((x) => x.id !== q.id))} aria-label={`Xóa câu ${index + 1}`}>
                    <Trash2 className="size-3.5" /> Xóa
                  </button>
                )}
              </div>
              <textarea aria-label={`Nội dung câu ${index + 1}`} className={field} rows={2} value={q.question} disabled={readOnly} placeholder="Câu có một chỗ trống ___"
                onChange={(e) => patch(q.id, { question: e.target.value })} />
              <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={`Đáp án đúng của câu ${index + 1}`}>
                {LETTERS.map((letter) => (
                  <label key={letter} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${q.answer === letter ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30' : 'border-line'}`}>
                    <input type="radio" name={`ans-${q.id}`} checked={q.answer === letter} disabled={readOnly} onChange={() => patch(q.id, { answer: letter })} aria-label={`Chọn ${letter} là đáp án đúng`} />
                    <span className="font-extrabold">{letter}.</span>
                    <input className="min-w-0 flex-1 bg-transparent outline-none" aria-label={`Đáp án ${letter}`} value={q.options[letter]} disabled={readOnly}
                      onChange={(e) => patch(q.id, { options: { ...q.options, [letter]: e.target.value } })} />
                  </label>
                ))}
              </div>
              <textarea aria-label={`Giải thích câu ${index + 1}`} className={`${field} mt-3`} rows={2} value={q.explanation} disabled={readOnly}
                placeholder="Giải thích (tiếng Việt)" onChange={(e) => patch(q.id, { explanation: e.target.value })} />
            </li>
          );
        })}
      </ol>
      {!readOnly && (
        <button type="button" className={button} onClick={() => setQuestions((qs) => [...qs, blank(nextId(qs))])}><Plus className="size-4" /> Thêm câu hỏi</button>
      )}

      <StudioDialog open={publishing} title="Xuất bản thành đề thi" onClose={() => setPublishing(false)}>
        <div className="space-y-4 text-sm">
          {allProblems.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
              <p className="font-bold">Cần sửa trước khi xuất bản:</p>
              <ul className="mt-1 list-disc pl-5">{allProblems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          <label className="block font-bold">Tên đề<input className={`${field} mt-1`} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="flex items-start gap-3 rounded-xl border border-line p-3">
            <input type="checkbox" className="mt-1" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
            <span>
              <b>Hiện cho học viên ngay</b>
              <span className="block text-xs text-content-muted">Đề sẽ xuất hiện trong danh sách đề thi và được đưa vào ngân hàng "Luyện theo Level" ở mức độ của bộ câu hỏi. Bỏ chọn để lưu ẩn và kiểm tra trước.</span>
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={button} onClick={() => setPublishing(false)}>Hủy</button>
            <button type="button" className={primary} onClick={() => void publish()} disabled={allProblems.length > 0 || questions.length === 0 || !name.trim() || busy !== ''}>
              {busy === 'publish' && <Loader2 className="size-4 animate-spin" />} Xuất bản
            </button>
          </div>
        </div>
      </StudioDialog>
    </div>
  );
};
