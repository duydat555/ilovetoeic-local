// Thumbnails and video in the listening library / lesson, and the cover panel in the Content Studio.
// Everything the pages talk to is synthetic (no account, database or AI); the MP4 is made with ffmpeg.
// Run (dev server on 5173):  CHROMIUM_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node tests/listening-video-cover.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/video-cover';
await fs.mkdir(output, { recursive: true });
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'vc-'));
const mp4Path = path.join(tmp, 'clip.mp4');
const jpgPath = path.join(tmp, 'cover.jpg');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=15:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=12',
  '-shortest', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4Path]);
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x2c4476:size=320x180:d=1', '-frames:v', '1', jpgPath]);
const mp4 = await fs.readFile(mp4Path);
const jpg = await fs.readFile(jpgPath);

const browser = await chromium.launch({
  headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map((k) => [k, true]));
const range = (route, body, type) => {
  const header = route.request().headers().range;
  const m = header && /bytes=(\d+)-(\d*)/.exec(header);
  if (!m) return route.fulfill({ body, contentType: type, headers: { 'Accept-Ranges': 'bytes' } });
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : body.length - 1;
  return route.fulfill({ status: 206, body: body.subarray(start, end + 1), contentType: type,
    headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${body.length}` } });
};

async function context(role) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 } });
  await ctx.addInitScript(() => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_coach_listening-lesson', 'done');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
  });
  await ctx.route('**/api/v1/**', (r) => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await ctx.route('**/api/v1/auth/me', (r) => r.fulfill({ json: { user: { id: 'u1', name: 'Học viên', email: 'a@example.invalid', role, approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await ctx.route('**/api/v1/features/effective', (r) => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await ctx.route('**/media/studio/**/*.mp4', (r) => range(r, mp4, 'video/mp4'));
  await ctx.route('**/media/studio/**/*.jpg', (r) => r.fulfill({ body: jpg, contentType: 'image/jpeg' }));
  return ctx;
}
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/503|offline|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return errors;
};

const sentences = [['Good morning, everyone.', 0.5, 3.5], ['Thank you for joining today.', 4, 7], ['Let us review the figures.', 7.5, 11]].map(([text, startTime, endTime], i) => ({
  id: `studio-aaaa1111-${i + 1}`, orderIndex: i, groupIndex: 1, startTime, endTime, text, translationVi: 'Bản dịch', words: null, phoneticUs: '',
  audioUrl: '/media/studio/p/source.mp4', videoUrl: '/media/studio/p/source.mp4', imageUrl: '/media/studio/p/cover.jpg', wordsToFill: [], distractors: [], checkOptions: {} }));
const SET = { id: 'studio-aaaa1111', categoryId: 'c1', categoryName: 'Video', title: 'Clip có hình', description: '', part: 'Part 3', difficulty: 'medium',
  audioUrl: '/media/studio/p/source.mp4', isPro: false, hasVideo: true, videoSourceType: 'file', coverImage: '/media/studio/p/cover.jpg', sentenceCount: 3, orderIndex: 1, completionRate: 0, progressStatus: 'new' };

const results = [];
const test = async (name, fn) => { await fn(); results.push(name); console.log('ok -', name); };

try {
  await test('lesson plays an uploaded video file in the stage', async () => {
    const ctx = await context('student');
    await ctx.route('**/api/v1/listening/sets/studio-aaaa1111', (r) => r.fulfill({ json: { success: true, set: SET, sentences, progress: {} } }));
    await ctx.route('**/api/v1/listening/progress', (r) => r.fulfill({ json: { success: true } }));
    await ctx.route('**/api/v1/listening/sentence-vocab', (r) => r.fulfill({ json: { items: [] } }));
    await ctx.route('**/api/v1/listening/sets/studio-aaaa1111/notes', (r) => r.fulfill({ json: { notes: [] } }));
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(`${origin}/listening/studio-aaaa1111?mode=watch`);
    const video = page.locator('[data-testid="stage-video"]');
    await video.waitFor({ state: 'attached', timeout: 25000 });
    await page.waitForFunction(() => document.querySelector('[data-testid="stage-video"]')?.readyState >= 1);
    assert.equal(await page.locator('audio').count(), 0, 'no separate audio element for a video file');
    assert.ok((await video.boundingBox()).height > 150, 'the video fills the stage');
    assert.ok(await video.getAttribute('poster'), 'the cover is the poster');
    await page.getByRole('button', { name: 'Phát', exact: true }).first().click();
    await page.waitForFunction(() => document.querySelector('[data-testid="stage-video"]').currentTime > 0.4, null, { timeout: 8000 });
    await page.screenshot({ path: `${output}/lesson-video.png` });
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('library cards show the lesson thumbnail and a video tag', async () => {
    const ctx = await context('student');
    await ctx.route('**/api/v1/listening/**', (r) => {
      const url = r.request().url();
      if (/\/listening\/categories/.test(url)) return r.fulfill({ json: { success: true, categories: [{ id: 'all', name: 'Tất cả', order_index: 0, set_count: 1 }] } });
      if (/\/listening\/summary/.test(url)) return r.fulfill({ json: { todayDone: 0, dailyGoal: 20, streakDays: 0, week: [], resume: null, counts: {}, reviewCount: 0 } });
      if (/\/listening\/sets/.test(url)) return r.fulfill({ json: { success: true, sets: [{ ...SET, kind: 'video', durationS: 11, noteCount: 0, modeProgress: {}, needsReview: false, weakCount: 0 }], total: 1, page: 1, limit: 24 } });
      return r.fulfill({ status: 503, json: { detail: 'offline' } });
    });
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(`${origin}/listening`);
    await page.getByText('Clip có hình').first().waitFor({ timeout: 25000 });
    await page.waitForFunction(() => [...document.images].some((i) => i.src.includes('/media/studio/p/cover.jpg') && i.naturalWidth > 0), null, { timeout: 8000 });
    await page.screenshot({ path: `${output}/library-thumb.png` });
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('studio editor: shows the cover, replaces it and removes it', async () => {
    const ctx = await context('admin');
    let proj = { id: 'p1', kind: 'listening', title: 'Clip', status: 'ready', progress: 100, error: null, mediaType: 'video', duration: 12, mediaUrl: '/media/studio/p/source.mp4',
      coverUrl: '/media/studio/p/cover.jpg', sourceVideoUrl: null, publishedRef: null, updatedAt: '2026-11-20T10:00:00',
      data: { segments: [{ id: 's1', start: 0.5, end: 3.5, text: 'Good morning.', translation: 'Chào.', words: ['morning'] }], settings: {} } };
    const calls = [];
    await ctx.route('**/api/v1/listening/categories', (r) => r.fulfill({ json: { success: true, categories: [{ id: 'ets-2026', name: 'ETS', order_index: 1, set_count: 1 }] } }));
    await ctx.route('**/api/v1/studio/projects/p1/cover', (r) => {
      const method = r.request().method();
      calls.push([method, r.request().postDataBuffer()?.length ?? 0]);
      proj = { ...proj, coverUrl: method === 'DELETE' ? null : '/media/studio/p/cover.jpg' };
      return r.fulfill({ json: proj });
    });
    await ctx.route('**/api/v1/studio/projects/p1', (r) => r.fulfill({ json: proj }));
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(`${origin}/admin/studio/p1`);
    const panel = page.getByTestId('cover-panel');
    await panel.waitFor({ timeout: 25000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="cover-panel"] img')].every((i) => i.naturalWidth > 0));
    assert.match(await panel.innerText(), /Học viên xem được video/);
    await panel.getByLabel('Chọn ảnh bìa').setInputFiles(jpgPath);
    await page.waitForFunction(() => true);
    await page.waitForTimeout(300);
    assert.deepEqual(calls[0], ['PUT', jpg.length]);
    await panel.getByRole('button', { name: 'Bỏ ảnh' }).click();
    await panel.getByRole('button', { name: 'Tải ảnh lên' }).waitFor();
    assert.equal(calls[1][0], 'DELETE');
    await page.screenshot({ path: `${output}/studio-cover.png` });
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('studio editor embeds the YouTube source and drives it from the timeline buttons', async () => {
    const ctx = await context('admin');
    // A stand-in for YouTube's IFrame API (no network): records calls and plays a fake clock after playVideo().
    await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: `
      window.__yt = { calls: [], time: 0 };
      window.YT = { Player: function (el, opts) {
        const self = this; self.t0 = null;
        window.__yt.opts = opts;
        el.innerHTML = '<iframe title="fake youtube" src="about:blank"></iframe>';
        this.getCurrentTime = () => (self.t0 === null ? window.__yt.time : window.__yt.time + (performance.now() - self.t0) / 1000);
        this.seekTo = (t) => { window.__yt.calls.push(['seek', t]); window.__yt.time = t; if (self.t0 !== null) self.t0 = performance.now(); };
        this.playVideo = () => { window.__yt.calls.push(['play']); self.t0 = performance.now(); opts.events.onStateChange({ data: 1 }); };
        this.pauseVideo = () => { window.__yt.calls.push(['pause']); window.__yt.time = this.getCurrentTime(); self.t0 = null; opts.events.onStateChange({ data: 2 }); };
        this.destroy = () => {};
        setTimeout(() => opts.events.onReady(), 20);
      } };
      window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();` }));
    const proj = { id: 'p1', kind: 'listening', title: 'Từ YouTube', status: 'ready', progress: 100, error: null, mediaType: 'audio', duration: 12, mediaUrl: '/media/studio/p/source.m4a',
      coverUrl: '/media/studio/p/cover.jpg', sourceVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', publishedRef: null, updatedAt: '2026-11-20T10:00:00',
      data: { source_video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', settings: {},
        segments: [{ id: 's1', start: 0.5, end: 3.5, text: 'Good morning.', translation: 'Chào.', words: ['morning'] }, { id: 's2', start: 4, end: 7, text: 'Thank you.', translation: 'Cảm ơn.', words: ['thank'] }] } };
    await ctx.route('**/api/v1/listening/categories', (r) => r.fulfill({ json: { success: true, categories: [] } }));
    await ctx.route('**/api/v1/studio/projects/p1', (r) => r.fulfill({ json: proj }));
    await ctx.route('**/media/studio/**/*.m4a', (r) => r.fulfill({ status: 404, body: '' }));
    const page = await ctx.newPage();
    const errors = watch(page);
    await page.goto(`${origin}/admin/studio/p1`);
    await page.getByTestId('youtube-stage').waitFor({ timeout: 25000 });
    await page.locator('[data-testid="youtube-stage"] iframe').waitFor();
    assert.equal(await page.locator('audio').count(), 0, 'the YouTube video replaces the audio element');
    assert.equal(await page.evaluate(() => window.__yt.opts.videoId), 'dQw4w9WgXcQ');
    await page.getByRole('button', { name: 'Phát', exact: true }).click();
    await page.getByRole('button', { name: 'Tạm dừng' }).waitFor();
    await page.getByRole('button', { name: 'Tạm dừng' }).click();
    await page.getByRole('button', { name: 'Phát', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Nghe câu này' }).click();
    await page.waitForFunction(() => window.__yt.calls.some((c) => c[0] === 'seek' && Math.abs(c[1] - 0.5) < 0.01));
    await page.waitForFunction(() => window.__yt.calls.filter((c) => c[0] === 'pause').length >= 2, null, { timeout: 8000 });   // stops at the sentence end
    await page.screenshot({ path: `${output}/studio-youtube.png` });
    assert.deepEqual(errors, []);
    await ctx.close();
  });
} finally {
  await browser.close();
  await fs.rm(tmp, { recursive: true, force: true });
}
console.log(`${results.length} browser checks passed`);
