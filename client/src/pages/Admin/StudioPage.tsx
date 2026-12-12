import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AudioLines, FileQuestion, Headphones, Link2, Loader2, Trash2, Upload, Video } from 'lucide-react';
import { normalizeMediaUrl } from '../../utils/mediaUrl';
import { studioService, type StudioProjectSummary } from '../../services/studio';
import { StudioDialog } from '../../components/studio/StudioDialog';
import { BoneyardSkeleton } from '../../components/common/BoneyardSkeleton';

const button = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold transition hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50';
const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand-500';
const card = 'rounded-3xl border border-line bg-surface p-5 shadow-xs sm:p-6';

const STATUS: Record<StudioProjectSummary['status'], { label: string; tone: string }> = {
  processing: { label: 'Đang xử lý', tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' },
  ready: { label: 'Sẵn sàng chỉnh sửa', tone: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200' },
  failed: { label: 'Gặp lỗi', tone: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200' },
  published: { label: 'Đã xuất bản', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200' },
};

export const StudioPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<StudioProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  const [toDelete, setToDelete] = useState<StudioProjectSummary | null>(null);

  const load = useCallback(async () => {
    try { setProjects(await studioService.list()); } catch (err) { setError(err instanceof Error ? err.message : 'Không tải được danh sách.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const anyProcessing = projects?.some((p) => p.status === 'processing') ?? false;
  useEffect(() => {
    if (!anyProcessing) return undefined;
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [anyProcessing, load]);

  // ---- upload
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState('');
  const [language, setLanguage] = useState<'en' | 'vi'>('en');
  const [uploading, setUploading] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const upload = async () => {
    if (!file) return;
    setUploading(0);
    setUploadError('');
    try {
      const created = await studioService.upload(file, fileTitle || file.name.replace(/\.[^.]+$/, ''), language, setUploading);
      setFile(null);
      setFileTitle('');
      await load();
      setProjects((list) => list ?? []);
      void created;
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không tải tệp lên được.');
    } finally {
      setUploading(null);
    }
  };

  // ---- import from a link
  const [linkUrl, setLinkUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const importLink = async () => {
    setImporting(true);
    setUploadError('');
    try {
      await studioService.importFromUrl(linkUrl.trim(), fileTitle, language);
      setLinkUrl('');
      setFileTitle('');
      await load();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không nhập được từ đường dẫn.');
    } finally {
      setImporting(false);
    }
  };

  // ---- questions
  const [q, setQ] = useState({ topic: '', count: 4, level: 3, focus: '' });
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const generate = async () => {
    setGenerating(true);
    setGenError('');
    try {
      await studioService.generateQuestions({ ...q, title: '' });
      setQ({ ...q, topic: '' });
      await load();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Không tạo được câu hỏi.');
    } finally {
      setGenerating(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    try { await studioService.remove(toDelete.id); setToDelete(null); await load(); } catch (err) { setError(err instanceof Error ? err.message : 'Không xóa được.'); setToDelete(null); }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-16 text-content">
      <header>
        <h1 className="text-xl font-black tracking-tight sm:text-2xl">Xưởng nội dung AI</h1>
        <p className="mt-1 text-xs font-semibold text-content-muted sm:text-sm">
          Biến một tệp âm thanh hoặc video thành bài luyện nghe có phụ đề, hoặc để AI soạn câu hỏi Part 5. Mọi thứ là bản nháp cho đến khi bạn xuất bản.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card} aria-labelledby="up-title">
          <h2 id="up-title" className="flex items-center gap-2 text-base font-extrabold"><AudioLines className="size-5 text-brand-600" /> Tạo bài luyện nghe từ tệp</h2>
          <p className="mt-1 text-xs text-content-muted">Tệp âm thanh (mp3, wav, m4a…) hoặc video (mp4, webm…) tối đa 200 MB, hoặc link YouTube / link tệp dài tối đa 60 phút. AI nghe, tách thành từng câu, dịch và gợi ý từ cần điền.</p>
          <div className="mt-4 space-y-3">
            <input ref={fileInput} type="file" hidden accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.mp4,.webm,.mov,.mkv"
              onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !fileTitle) setFileTitle(f.name.replace(/\.[^.]+$/, '')); setUploadError(''); }} />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading !== null}
              className="flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-line px-4 py-6 text-sm font-semibold text-content-muted transition hover:border-brand-500 hover:text-content disabled:opacity-60">
              <Upload className="size-6" />
              {file ? <span className="text-content">{file.name} ({(file.size / 1048576).toFixed(1)} MB)</span> : 'Chọn tệp âm thanh hoặc video'}
            </button>
            {file && (
              <>
                <label className="block text-xs font-bold">Tên bài<input className={`${field} mt-1`} value={fileTitle} onChange={(e) => setFileTitle(e.target.value)} /></label>
                <label className="block text-xs font-bold">Ngôn ngữ trong tệp
                  <select className={`${field} mt-1`} value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'vi')}>
                    <option value="en">Tiếng Anh</option><option value="vi">Tiếng Việt</option>
                  </select>
                </label>
                <button type="button" className={primary} onClick={() => void upload()} disabled={uploading !== null}>
                  {uploading !== null && <Loader2 className="size-4 animate-spin" />}
                  {uploading !== null ? `Đang tải lên ${Math.round(uploading * 100)}%` : 'Tải lên và để AI xử lý'}
                </button>
              </>
            )}
            <div className="flex items-center gap-3 text-xs font-bold text-content-muted"><span className="h-px flex-1 bg-line" />hoặc dán đường dẫn<span className="h-px flex-1 bg-line" /></div>
            <div className="flex gap-2">
              <input className={`${field} min-w-0 flex-1`} inputMode="url" placeholder="Link YouTube hoặc link tệp mp3/mp4" value={linkUrl}
                onChange={(e) => { setLinkUrl(e.target.value); setUploadError(''); }} disabled={importing} aria-label="Đường dẫn video hoặc âm thanh" />
              <button type="button" className={primary} onClick={() => void importLink()} disabled={importing || !/^https?:\/\/\S+$/i.test(linkUrl.trim())}>
                {importing ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Nhập
              </button>
            </div>
            {!file && <label className="block text-xs font-bold">Ngôn ngữ trong video
              <select className={`${field} mt-1`} value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'vi')}>
                <option value="en">Tiếng Anh</option><option value="vi">Tiếng Việt</option>
              </select>
            </label>}
            {uploadError && <p role="alert" className="text-sm text-rose-600">{uploadError}</p>}
          </div>
        </section>

        <section className={card} aria-labelledby="gen-title">
          <h2 id="gen-title" className="flex items-center gap-2 text-base font-extrabold"><FileQuestion className="size-5 text-brand-600" /> Soạn câu hỏi Part 5 bằng AI</h2>
          <p className="mt-1 text-xs text-content-muted">AI viết câu, rồi tự giải lại để loại những câu có đáp án chưa chắc chắn. Bạn vẫn cần đọc lại trước khi xuất bản.</p>
          <div className="mt-4 space-y-3">
            <label className="block text-xs font-bold">Chủ đề
              <input className={`${field} mt-1`} value={q.topic} placeholder="Ví dụ: họp hành và email công việc" maxLength={300} onChange={(e) => setQ({ ...q, topic: e.target.value })} />
            </label>
            <label className="block text-xs font-bold">Trọng tâm ngữ pháp (không bắt buộc)
              <input className={`${field} mt-1`} value={q.focus} placeholder="Ví dụ: giới từ, thì hiện tại hoàn thành" maxLength={120} onChange={(e) => setQ({ ...q, focus: e.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-bold">Số câu (1-12)
                <input type="number" min={1} max={12} className={`${field} mt-1`} value={q.count} onChange={(e) => setQ({ ...q, count: Math.min(12, Math.max(1, Number(e.target.value) || 1)) })} />
              </label>
              <label className="block text-xs font-bold">Độ khó
                <select className={`${field} mt-1`} value={q.level} onChange={(e) => setQ({ ...q, level: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>Level {l}</option>)}
                </select>
              </label>
            </div>
            <button type="button" className={primary} onClick={() => void generate()} disabled={generating || q.topic.trim().length < 3}>
              {generating && <Loader2 className="size-4 animate-spin" />} Tạo câu hỏi
            </button>
            {genError && <p role="alert" className="text-sm text-rose-600">{genError}</p>}
          </div>
        </section>
      </div>

      <section className={card} aria-labelledby="list-title">
        <h2 id="list-title" className="text-base font-extrabold">Dự án của bạn</h2>
        {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
        {projects === null && !error && <div className="mt-3"><BoneyardSkeleton variant="row" count={3} /></div>}
        {projects?.length === 0 && <p className="mt-3 text-sm text-content-muted">Chưa có dự án nào. Hãy tải một tệp lên hoặc tạo bộ câu hỏi.</p>}
        <ul className="mt-3 divide-y divide-line">
          {projects?.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
              {p.kind === 'listening' && (
                <span className="relative flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-elevated text-content-muted" aria-hidden="true">
                  {p.coverUrl ? <img src={normalizeMediaUrl(p.coverUrl)} alt="" className="size-full object-cover" loading="lazy" draggable={false} />
                    : p.mediaType === 'video' ? <Video className="size-5" /> : <Headphones className="size-5" />}
                </span>
              )}
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => navigate(`/admin/studio/${p.id}`)} disabled={p.status === 'processing'}>
                <span className="block truncate text-sm font-bold">{p.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-content-muted">
                  {p.kind === 'listening' ? (p.mediaType === 'video' ? 'Luyện nghe · video' : 'Luyện nghe · âm thanh') : 'Câu hỏi Part 5'}
                  <span className={`rounded-full px-2 py-0.5 font-bold ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span>
                  {p.status === 'processing' && <span className="tabular-nums">{p.progress}%</span>}
                </span>
                {p.status === 'failed' && p.error && <span className="mt-1 block text-xs text-rose-600">{p.error}</span>}
                {p.status === 'processing' && (
                  <span className="mt-2 block h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <span className="block h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${Math.max(4, p.progress)}%` }} />
                  </span>
                )}
              </button>
              <button type="button" className={button} onClick={() => setToDelete(p)} aria-label={`Xóa ${p.title}`}><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      </section>

      <StudioDialog open={toDelete !== null} title="Xóa dự án này?" onClose={() => setToDelete(null)}>
        <p className="text-sm text-content-muted">"{toDelete?.title}" và tệp đã tải lên sẽ bị xóa vĩnh viễn. Bộ đề đã xuất bản (nếu có) không bị ảnh hưởng.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={button} onClick={() => setToDelete(null)}>Hủy</button>
          <button type="button" className="inline-flex items-center rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700" onClick={() => void remove()}>Xóa</button>
        </div>
      </StudioDialog>
    </div>
  );
};

export default StudioPage;
