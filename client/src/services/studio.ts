import { API_BASE_URL, authFetch, sessionService } from './backend';
import type { Segment } from '../components/studio/timelineLogic';

export type StudioStatus = 'processing' | 'ready' | 'failed' | 'published';

export interface StudioQuestion {
  id: string;
  question: string;
  options: Record<'A' | 'B' | 'C' | 'D', string>;
  answer: '' | 'A' | 'B' | 'C' | 'D';
  explanation: string;
  point?: string;
}

export interface StudioProjectSummary {
  id: string;
  kind: 'listening' | 'questions';
  title: string;
  status: StudioStatus;
  progress: number;
  error: string | null;
  mediaType: 'audio' | 'video' | null;
  duration: number | null;
  mediaUrl: string | null;
  /** Thumbnail of the lesson: a frame of the video, YouTube's picture, or one the admin uploaded. */
  coverUrl?: string | null;
  sourceVideoUrl?: string | null;
  publishedRef: string | null;
  updatedAt: string;
}

export interface StudioProject extends StudioProjectSummary {
  data: {
    segments?: Segment[];
    questions?: StudioQuestion[];
    settings?: { part?: string; difficulty?: string };
    level?: number;
    topic?: string;
    discarded?: number;
    source_video_url?: string;
  };
}

export interface ParsedRow {
  start: number | null;
  end: number | null;
  text: string;
  translation: string;
  words: string[];
}

const withToken = (init: RequestInit = {}): RequestInit => {
  const headers = new Headers(init.headers);
  const token = sessionService.getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return { ...init, headers };
};

export const studioService = {
  async list(): Promise<StudioProjectSummary[]> {
    return (await authFetch<{ projects: StudioProjectSummary[] }>('/studio/projects')).projects;
  },

  get(id: string): Promise<StudioProject> {
    return authFetch<StudioProject>(`/studio/projects/${encodeURIComponent(id)}`);
  },

  save(id: string, data: StudioProject['data'], title?: string): Promise<StudioProject> {
    return authFetch<StudioProject>(`/studio/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ title, data }),
    });
  },

  remove(id: string): Promise<void> {
    return authFetch(`/studio/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  generateQuestions(input: { topic: string; count: number; level: number; focus: string; title: string }): Promise<StudioProjectSummary> {
    return authFetch<StudioProjectSummary>('/studio/projects/questions', { method: 'POST', body: JSON.stringify(input) });
  },

  enrich(id: string, segmentIds: string[]): Promise<{ failedBatches: number; data: StudioProject['data'] }> {
    return authFetch(`/studio/projects/${encodeURIComponent(id)}/enrich`, {
      method: 'POST',
      body: JSON.stringify({ segment_ids: segmentIds }),
    });
  },

  publish(id: string, body: Record<string, unknown>): Promise<{ publishedRef: string }> {
    return authFetch(`/studio/projects/${encodeURIComponent(id)}/publish`, { method: 'POST', body: JSON.stringify(body) });
  },

  /** Upload with progress. fetch() cannot report upload progress, so this uses XMLHttpRequest. */
  upload(file: File, title: string, language: 'en' | 'vi', onProgress: (fraction: number) => void): Promise<StudioProjectSummary> {
    return new Promise((resolve, reject) => {
      const query = `filename=${encodeURIComponent(file.name)}&title=${encodeURIComponent(title)}&language=${language}`;
      const request = new XMLHttpRequest();
      request.open('POST', `${API_BASE_URL}/studio/projects/upload?${query}`);
      const token = sessionService.getToken();
      if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
      request.setRequestHeader('Content-Type', 'application/octet-stream');
      request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
      request.onerror = () => reject(new Error('Mất kết nối khi tải tệp lên.'));
      request.onload = () => {
        let body: { detail?: string } & Partial<StudioProjectSummary> = {};
        try { body = JSON.parse(request.responseText); } catch { /* keep empty */ }
        if (request.status >= 200 && request.status < 300) resolve(body as StudioProjectSummary);
        else reject(new Error(typeof body.detail === 'string' ? body.detail : 'Không tải tệp lên được.'));
      };
      request.send(file);
    });
  },

  /** Replace the thumbnail with a JPG, PNG or WebP picture (max 4 MB). */
  async uploadCover(id: string, file: File): Promise<StudioProject> {
    const response = await fetch(`${API_BASE_URL}/studio/projects/${encodeURIComponent(id)}/cover`, withToken({
      method: 'PUT', body: file, headers: { 'Content-Type': 'application/octet-stream' },
    }));
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Không tải được ảnh bìa.');
    return body as StudioProject;
  },

  removeCover(id: string): Promise<StudioProject> {
    return authFetch<StudioProject>(`/studio/projects/${encodeURIComponent(id)}/cover`, { method: 'DELETE' });
  },

  importFromUrl(url: string, title: string, language: 'en' | 'vi'): Promise<StudioProjectSummary> {
    return authFetch('/studio/projects/from-url', { method: 'POST', body: JSON.stringify({ url, title, language }) });
  },

  async downloadDocx(id: string, filename: string): Promise<void> {
    const response = await fetch(`${API_BASE_URL}/studio/projects/${encodeURIComponent(id)}/export.docx`, withToken());
    if (!response.ok) throw new Error('Không xuất được tệp Word.');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename.replace(/[^\w-]+/g, '_') || 'studio'}.docx`;
    link.click();
    URL.revokeObjectURL(url);
  },

  async parseDocx<K extends 'listening' | 'questions'>(
    kind: K, file: File,
  ): Promise<K extends 'listening' ? { segments: ParsedRow[] } : { questions: StudioQuestion[] }> {
    return authFetch(`/studio/docx/parse?kind=${kind}`, {
      method: 'POST', body: await file.arrayBuffer(), headers: { 'Content-Type': 'application/octet-stream' },
    });
  },
};
