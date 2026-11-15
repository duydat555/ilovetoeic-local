// Content Studio in a real browser (headless Chromium). Everything the page talks to is synthetic: no account, database or AI.
// Run inside the frontend container while `npm run dev` is up:  node tests/studio-editor.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = '.playwright-mcp/studio-audit';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,   // Alpine containers: apk add chromium, CHROMIUM_PATH=/usr/bin/chromium
  args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'],
});

const FLAGS = Object.fromEntries(['arena', 'dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history',
  'ranking', 'profile', 'settings', 'feedback', 'ai_voice', 'national_day_theme'].map(k => [k, k !== 'arena' && k !== 'national_day_theme']));

// 23 s of quiet tone as a WAV, so the real waveform + <audio> code paths run.
const wav = (seconds = 23, rate = 8000) => {
  const n = seconds * rate;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(6000 * Math.sin(2 * Math.PI * 220 * i / rate) * (0.4 + 0.6 * Math.abs(Math.sin(i / 2000)))), 44 + i * 2);
  return buf;
};

const SEGMENTS = [
  ['Good morning, everyone.', 'Chào buổi sáng mọi người.', ['morning', 'everyone'], 0, 1.2],
  ['Thank you for joining today.', 'Cảm ơn đã tham gia hôm nay.', ['joining', 'today'], 1.6, 4.5],
  ['First, I would like to review the figures.', 'Đầu tiên, tôi muốn xem lại các con số.', ['review', 'figures'], 4.8, 8.4],
  ['Our revenue increased by twelve percent.', 'Doanh thu tăng mười hai phần trăm.', ['revenue', 'increased'], 8.7, 14],
  ['However, shipping delays caused complaints.', 'Tuy nhiên, giao hàng chậm gây phàn nàn.', ['shipping', 'delays'], 14.5, 18.5],
  ['Please send me your suggestions.', 'Vui lòng gửi ý kiến cho tôi.', ['send', 'suggestions'], 18.9, 22.1],
].map(([text, translation, words, start, end], i) => ({ id: `s${i + 1}`, text, translation, words, start, end }));

const project = (over = {}) => ({
  id: 'p1', kind: 'listening', title: 'Quarterly meeting', status: 'ready', progress: 100, error: null, mediaType: 'audio', duration: 22.89,
  mediaUrl: '/media/studio/p1/source.wav', publishedRef: null, updatedAt: '2026-11-09T10:00:00',
  data: { segments: SEGMENTS, settings: { part: 'Part 4', difficulty: 'easy' } }, ...over,
});

async function open({ viewport = { width: 1280, height: 900 }, proj = project() } = {}) {
  const context = await browser.newContext({ viewport });
  const errors = [];
  const calls = { save: [], publish: [], enrich: [] };
  await context.addInitScript(() => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-admin-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_legacy_data_migrated_v3:admin-fixture', 'true');
  });
  await context.route('**/api/v1/**', route => route.fulfill({ status: 503, json: { detail: 'Fixture offline' } }));
  await context.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: {
    id: 'admin-fixture', name: 'Teacher', email: 'teacher@example.invalid', role: 'admin', approvalStatus: 'approved',
    hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', route => route.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/listening/categories', route => route.fulfill({ json: { success: true, categories: [
    { id: 'all', name: 'Tất cả', order_index: 0, set_count: 0 }, { id: 'ets-2026', name: 'Đề ETS 2026', order_index: 1, set_count: 3 }] } }));
  await context.route('**/api/v1/studio/projects/p1', async route => {
    const request = route.request();
    if (request.method() === 'PUT') {
      const body = request.postDataJSON();
      calls.save.push(body);
      proj = { ...proj, title: body.title ?? proj.title, data: { ...proj.data, ...body.data } };
    }
    await route.fulfill({ json: proj });
  });
  await context.route('**/api/v1/studio/projects/p1/publish', async route => {
    calls.publish.push(route.request().postDataJSON());
    proj = { ...proj, status: 'published', publishedRef: 'studio-p1' };
    await route.fulfill({ json: { success: true, publishedRef: 'studio-p1' } });
  });
  await context.route('**/api/v1/studio/projects/p1/enrich', async route => {
    calls.enrich.push(route.request().postDataJSON());
    await route.fulfill({ json: { failedBatches: 0, data: proj.data } });
  });
  await context.route('**/api/v1/studio/projects', route => route.fulfill({ json: { projects: [
    { ...project(), data: undefined },
    { ...project({ id: 'p2', title: 'Đang xử lý', status: 'processing', progress: 40 }), data: undefined },
    { ...project({ id: 'p3', kind: 'questions', title: 'Part 5: meetings', mediaType: null, mediaUrl: null }), data: undefined }] } }));
  await context.route('**/media/studio/**', route => route.fulfill({ body: wav(), contentType: 'audio/wav', headers: { 'Accept-Ranges': 'bytes' } }));
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Fixture offline|503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors, calls };
}

const results = [];
async function test(name, run, options) {
  const env = await open(options);
  try { await run(env); results.push(name); console.log('ok -', name); }
  catch (error) { await env.page.screenshot({ path: `${output}/FAILED-${results.length}.png` }).catch(() => {}); throw error; }
  finally { await env.context.close(); }
}
const shot = (page, name) => page.screenshot({ path: `${output}/${name}.png`, fullPage: false });
const blocks = page => page.locator('[role="group"][aria-label="Dòng thời gian của các câu"] [role="button"]');
const times = async page => (await blocks(page).evaluateAll(els => els.map(e => e.getAttribute('aria-label'))));
const surfaceBox = async page => page.locator('[role="group"][aria-label="Dòng thời gian của các câu"] > div').boundingBox();

try {
  await test('the list shows projects with their status and a progress bar while processing', async ({ page, errors }) => {
    await page.goto(`${origin}/admin/studio`);
    await page.getByRole('heading', { name: 'Xưởng nội dung AI', level: 1 }).waitFor();
    await page.getByText('Quarterly meeting').waitFor();
    assert.ok(await page.getByText('Đang xử lý').count() >= 1);
    assert.ok(await page.getByText('40%').count() >= 1);
    assert.ok(await page.getByText('Câu hỏi Part 5').count() >= 1);
    await shot(page, 'list-desktop');
    assert.deepEqual(errors, []);
  });

  await test('editor: timeline renders every sentence, with a waveform, and selection follows clicks', async ({ page, errors }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await page.getByRole('group', { name: 'Dòng thời gian của các câu' }).waitFor();
    assert.equal(await blocks(page).count(), 6);
    await blocks(page).nth(2).click();
    assert.equal(await blocks(page).nth(2).getAttribute('aria-pressed'), 'true');
    assert.equal(await blocks(page).nth(0).getAttribute('aria-pressed'), 'false');
    await page.waitForFunction(() => document.querySelector('canvas')?.getContext('2d').getImageData(0, 0, 400, 56).data.some(v => v !== 0), null, { timeout: 8000 });
    await shot(page, 'editor-desktop');
    assert.deepEqual(errors, []);
  });

  await test('dragging an edge resizes a sentence, undo restores it, and neighbours are respected', async ({ page }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await blocks(page).first().waitFor();
    const before = await times(page);
    const block = await blocks(page).nth(1).boundingBox();
    // right edge handle of sentence 2 (ends at 4.5s, sentence 3 starts at 4.8s): dragging far right must stop at 4.8
    await page.mouse.move(block.x + block.width - 4, block.y + block.height / 2);
    await page.mouse.down();
    await page.mouse.move(block.x + block.width + 400, block.y + block.height / 2, { steps: 8 });
    await page.mouse.up();
    const after = await times(page);
    assert.notEqual(after[1], before[1]);
    assert.match(after[1], /0:04\.8/);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await times(page), before);
    await page.keyboard.press('Control+Shift+z');
    assert.equal((await times(page))[1], after[1]);
  });

  await test('keyboard: S splits at the playhead, Delete removes the selected sentence, arrows nudge a focused block', async ({ page }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await blocks(page).first().waitFor();
    const box = await surfaceBox(page);
    const pxPerSecond = box.width / 22.89;
    await page.mouse.click(box.x + 11 * pxPerSecond, box.y + 12);       // ruler at 11s, inside sentence 4 (8.7-14)
    await page.keyboard.press('s');
    assert.equal(await blocks(page).count(), 7);
    await page.keyboard.press('Delete');
    assert.equal(await blocks(page).count(), 6);
    await blocks(page).nth(0).focus();
    const first = (await times(page))[0];
    await page.keyboard.press('ArrowRight');
    assert.notEqual((await times(page))[0], first);
  });

  await test('editing marks the page unsaved, Save sends the edit, and the badge returns to saved', async ({ page, calls }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await page.getByText('Đã lưu', { exact: true }).waitFor();
    const text = page.getByLabel('Bản dịch').first();
    await text.fill('Chào buổi sáng, các bạn!');
    await page.getByText('Chưa lưu', { exact: true }).waitFor();
    await page.keyboard.press('Control+s');                              // focus is in a field, so use the button
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await page.getByText('Đã lưu', { exact: true }).waitFor();
    assert.equal(calls.save.length >= 1, true);
    assert.equal(calls.save.at(-1).data.segments[0].translation, 'Chào buổi sáng, các bạn!');
  });

  await test('publishing is blocked while a sentence has no translation, then works', async ({ page, calls }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await page.getByLabel('Bản dịch').nth(2).fill('');
    await page.getByRole('button', { name: 'Xuất bản', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await dialog.getByText('Câu 3: chưa có bản dịch.').waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Xuất bản' }).isDisabled(), true);
    await page.waitForTimeout(450);                                      // let the enter animation finish before the picture
    await shot(page, 'publish-blocked');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.getByLabel('Bản dịch').nth(2).fill('Đầu tiên, xem lại số liệu.');
    await page.getByRole('button', { name: 'Xuất bản', exact: true }).first().click();
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Xuất bản' }).click();
    await page.getByText('Đã xuất bản thành bộ luyện nghe').waitFor();
    assert.equal(calls.publish[0].category_id, 'ets-2026');
    assert.equal(calls.publish[0].part, 'Part 4');
  });

  await test('on a phone nothing overflows the page and the timeline scrolls on its own', async ({ page, errors }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await blocks(page).first().waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `page scrolls sideways by ${overflow}px`);
    const scroller = await page.locator('[role="group"][aria-label="Dòng thời gian của các câu"]').evaluate(el => el.scrollWidth > el.clientWidth);
    assert.equal(scroller, true);
    await shot(page, 'editor-phone');
    assert.deepEqual(errors, []);
  }, { viewport: { width: 390, height: 844 } });

  await test('a published project is read-only', async ({ page }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await page.getByText('Chỉnh sửa tại đây sẽ không đổi bộ đã xuất bản').waitFor();
    assert.equal(await page.getByLabel('Bản dịch').first().isDisabled(), true);
    assert.equal(await page.getByRole('button', { name: 'Xuất bản', exact: true }).first().isDisabled(), true);
  }, { proj: project({ status: 'published', publishedRef: 'studio-p1' }) });
  const QUESTIONS = [
    { id: 'q1', question: 'She ___ here since 2020.', options: { A: 'works', B: 'has worked', C: 'is working', D: 'work' }, answer: 'B', explanation: 'Since + hiện tại hoàn thành.' },
    { id: 'q2', question: 'No blank in this sentence.', options: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: '', explanation: '' },
  ];
  await test('questions editor flags broken questions, blocks publishing, and sends the visibility choice', async ({ page, calls }) => {
    await page.goto(`${origin}/admin/studio/p1`);
    await page.getByLabel('Nội dung câu 2').waitFor();
    await page.getByText('thiếu chỗ trống ___; chưa chọn đáp án đúng').waitFor();
    await page.getByRole('button', { name: 'Xuất bản', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Câu 2: thiếu chỗ trống ___.').waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Xuất bản' }).isDisabled(), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Xóa câu 2' }).click();
    await page.getByRole('button', { name: 'Xuất bản', exact: true }).first().click();
    await dialog.getByLabel('Hiện cho học viên ngay').uncheck();
    await dialog.getByRole('button', { name: 'Xuất bản' }).click();
    await page.getByText('đã được xuất bản thành đề').waitFor();
    assert.deepEqual(calls.publish.at(-1), { name: 'Part 5: meetings', visible: false });
    assert.equal(calls.save.at(-1).data.questions.length, 1);                // the broken one was removed before saving
    await shot(page, 'questions-editor');
  }, { proj: project({ kind: 'questions', title: 'Part 5: meetings', mediaType: null, mediaUrl: null, data: { questions: QUESTIONS, level: 3 } }) });
  console.log(`\n${results.length} browser checks passed`);
} finally {
  await browser.close();
}
