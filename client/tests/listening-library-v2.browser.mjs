// Listening library v2 in headless Chromium with a synthetic API. Run inside the frontend container from /app:
//   CHROMIUM_PATH=/usr/bin/chromium SHOT_DIR=/tmp/shots node tests/listening-library-v2.browser.mjs
// LIVE=1 TOKEN=... API_HOST_RULE=1 also takes one screenshot against the real backend.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/listening-library-v2';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', ...(process.env.LIVE ? ['--host-resolver-rules=MAP localhost:8000 backend:8000'] : [])] });
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map(k => [k, true]));

const iso = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const PARTS = ['Mô tả tranh', 'Hỏi & Đáp', 'Đoạn hội thoại', 'Bài nói ngắn'];
const mp = (a, b = 0, c = 0, d = 0, e = 0) => Object.fromEntries(['shadowing', 'dictation', 'choose', 'copy', 'full'].map((k, i) => [k, { rate: [a, b, c, d, e][i] / 100, done: 0, best: null }]));
const base = (o) => ({ categoryId: 'c', categoryName: 'Công sở', description: '', difficulty: 'medium', audioUrl: '', isPro: false, hasVideo: false, videoSourceType: '', coverImage: '', completionRate: 0, lastSentenceIndex: 0, progressStatus: 'not_started', notesCount: 0, modeProgress: mp(0), lastMode: null, needsReview: false, weakCount: 0, lastStudiedAt: null, durationS: null, noteCount: 0, ...o });
const sets = [];
let idx = 0;
const studio = [
  ['Sadie Sink Thinks Eleven Died in the Stranger Things 5 Finale', 'video', 112, 580, 'medium', mp(42, 20, 10), 'shadowing', 4],
  ['Họp nhóm hàng tuần: lên lịch và báo cáo', 'video', 14, 83, 'medium', mp(100, 60, 30, 0, 40), 'dictation', 0],
  ['How to Negotiate Your Salary Without Feeling Awkward', 'podcast', 86, 725, 'hard', mp(20), 'shadowing', 6],
  ['Airport Check-in: Everything You Need to Say', 'video', 54, 390, 'easy', mp(0), null, 0],
  ['Tips for a Great Job Interview', 'podcast', 73, 612, 'medium', mp(100, 100, 100, 100, 100), 'full', 0],
];
studio.forEach(([title, kind, n, dur, difficulty, modeProgress, lastMode, weak], i) => sets.push(base({ id: `studio-${i}`, title, kind, part: null, hasVideo: kind === 'video', sentenceCount: n, durationS: dur, difficulty, modeProgress, lastMode, weakCount: weak, needsReview: weak > 0, orderIndex: idx++, lastStudiedAt: lastMode ? iso(30 + i * 40) : null, noteCount: i === 0 ? 2 : 0, categoryName: ['The Tonight Show', 'Office English', 'Business English Pod', 'Travel Basics', 'Career Talk'][i], coverImage: i === 1 ? 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="%23345"/></svg>' : '' })));
for (let t = 1; t <= 3; t++) for (let p = 1; p <= 4; p++) {
  const started = (t === 1 && p <= 3) || (t === 2 && p === 1);
  sets.push(base({
    id: `set-ets-2026-t${t}-p${p}`, title: `Test ${t} - Part ${p}: ${PARTS[p - 1]}`, kind: 'ets', part: p, categoryId: 'ets-2026', categoryName: 'ETS 2026',
    difficulty: p === 1 ? 'hard' : p === 2 ? 'easy' : 'medium', sentenceCount: [24, 102, 122, 73][p - 1], durationS: [720, 760, 1200, 900][p - 1],
    modeProgress: started ? mp(p === 2 ? 100 : 40, 30, p === 1 ? 20 : 0) : mp(0), lastMode: started ? 'dictation' : null, orderIndex: idx++,
    lastStudiedAt: started ? iso(60 + p * 20) : null, needsReview: t === 1 && p === 1, weakCount: t === 1 && p === 1 ? 5 : 0, noteCount: t === 1 && p === 3 ? 1 : 0,
  }));
}
const summary = { todayDone: 14, dailyGoal: 20, streakDays: 6, week: Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.now() - (6 - i) * 86400e3).toISOString().slice(0, 10), done: i < 6 })), resume: { setId: 'studio-0', title: sets[0].title, mode: 'shadowing', sentenceIndex: 46, total: 112, rate: 0.14, hasVideo: true, coverImage: null, lastStudiedAt: iso(0.15) }, counts: { shadowing: 13, dictation: 9, choose: 6, copy: 3, full: 5 }, reviewCount: 2 };
const notes = [{ id: 'n1', sentenceId: null, word: 'schedule', note: 'đọc là /ˈskedʒuːl/, không phải “sê-đun”.', createdAt: iso(24) }];

async function open({ coach = false, viewport, dark = false, empty = false, state = 'normal', path = '/listening', newUser = false }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.addInitScript(([d, c]) => {
    if (!sessionStorage.getItem('lv-init')) {
      sessionStorage.setItem('lv-init', '1');
      localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
      localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
      localStorage.setItem('toeic_master_theme', d ? 'dark' : 'light');
      for (const k of ['toeic_tour_completed', 'toeic_tour_completed_general', 'toeic_tour_completed_listening', 'toeic_tour_completed_listening-practice', 'toeic_tour_completed_dashboard', ]) localStorage.setItem(k, 'true');
      if (!c) localStorage.setItem('toeic_coach_listening-library', 'done');
    }
  }, [dark, coach]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  if (!process.env.LIVE) {
    await context.route('**/api/v1/**', r => r.fulfill({ status: 503, json: { detail: 'offline' } }));
    await context.route('**/api/v1/auth/me', r => r.fulfill({ json: { user: { id: 'u1', name: 'Học viên', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
    await context.route('**/api/v1/features/effective', r => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
    await context.route('**/api/v1/listening/categories', r => r.fulfill({ json: { categories: [{ id: 'ets-2026', name: 'ETS 2026', order_index: 0, set_count: 12 }, { id: 'c', name: 'Công sở', order_index: 1, set_count: 5 }] } }));
    await context.route('**/api/v1/listening/tests-summary**', r => r.fulfill({ json: { success: true, year: 2026, tests: [{ testNumber: 1, title: 'Test 01', year: 2026, setCount: 4, sentenceCount: 100, partCounts: {}, completedSets: 1, completionRate: 25 }] } }));
    await context.route('**/api/v1/listening/mix-random**', r => r.fulfill({ json: { success: true, total: 2, videoCount: 2, audioCount: 2, sets: sets.slice(1, 5).map(s => ({ ...s, part: s.part ? `Part ${s.part}` : '' })) } }));
    await context.route('**/api/v1/listening/summary', r => r.fulfill(newUser ? { json: { ...summary, todayDone: 0, streakDays: 0, resume: null, week: summary.week.map(d => ({ ...d, done: false })), counts: {} } } : { json: summary }));
    await context.route('**/api/v1/listening/sets/*/notes', r => r.fulfill({ json: { success: true, notes } }));
    await context.route('**/api/v1/listening/sets?**', async r => {
      if (state === 'loading') await new Promise(res => setTimeout(res, 4000));
      const list = empty ? [] : newUser ? sets.map(s => base({ ...s, modeProgress: mp(0), lastMode: null, needsReview: false, weakCount: 0, lastStudiedAt: null })) : sets;
      return r.fulfill({ json: { success: true, total: list.length, page: 1, pageSize: 100, totalPages: 1, sets: list } });
    });
  } else {
    await context.addInitScript((t) => localStorage.setItem('toeic_master_auth_token', t), process.env.TOKEN || '');
  }
  await page.goto(`${origin}${path}`);
  await page.waitForSelector('h1:has-text("Luyện nghe hôm nay")', { timeout: 20000 });
  if (state !== 'loading') await page.waitForSelector(empty ? '.lv-empty' : '.lv-lc', { timeout: 20000 });
  await page.waitForTimeout(state === 'loading' ? 500 : 1500);
  return { context, page, errors };
}

const fail = [];
const check = (cond, msg) => { if (!cond) fail.push(msg); };
const report = [];
const overflowOf = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || (document.querySelector('main')?.scrollWidth ?? 0) > (document.querySelector('main')?.clientWidth ?? 0) + 1);
const shot = async (page, name, full = true) => {
  // The app shell scrolls <main>; expand it for full-page shots.
  if (full) await page.addStyleTag({ content: 'html,body,#root{height:auto!important;overflow:visible!important} .h-screen{height:auto!important} main{overflow:visible!important;height:auto!important}' }).catch(() => {});
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: full });
};

if (process.env.LIVE) {
  const { context, page, errors } = await open({ viewport: { width: 1280, height: 900 } });
  await shot(page, 'live-d-light');
  check(errors.length === 0, `live: console errors ${errors.join(' | ')}`);
  await context.close(); await browser.close();
  console.log(fail.length ? `FAIL\n${fail.join('\n')}` : 'LIVE OK');
  process.exit(fail.length ? 1 : 0);
}

for (const [name, viewport, dark] of [
  ['d-light', { width: 1280, height: 900 }, false], ['d-dark', { width: 1280, height: 900 }, true],
  ['m-light', { width: 390, height: 844 }, false], ['m-dark', { width: 390, height: 844 }, true],
]) {
  const { context, page, errors } = await open({ viewport, dark });
  const mobile = viewport.width < 700;
  const ov = await overflowOf(page);
  check(!ov, `${name}: horizontal overflow`);
  check(await page.locator('#lv-resume').count() === 1 && await page.locator('#lv-skills').count() === 1 && await page.locator('#lv-fbar').count() === 1, `${name}: coach anchors`);
  check((await page.locator('.lv-goal-ring .lv-mid b').textContent()).trim() === '14', `${name}: goal ring value`);
  check(await page.locator('.lv-week > span').count() === 7, `${name}: 7 week dots`);
  check(await page.locator('.lv-part').count() === 4, `${name}: 4 part cards`);
  check((await page.locator('.lv-hc a.lv-btn.primary').getAttribute('href')) === '/listening/studio-0?mode=shadowing', `${name}: resume link`);
  await shot(page, `library-${name}`);
  if (mobile) { await page.screenshot({ path: `${output}/library-${name}-top.png`, fullPage: true, clip: { x: 0, y: 0, width: 390, height: 1500 } }); await page.screenshot({ path: `${output}/library-${name}-mid.png`, fullPage: true, clip: { x: 0, y: 1500, width: 390, height: 1500 } }); }

  if (name === 'd-light') {
    // skill tile -> every card opens that mode, and it survives a reload
    await page.locator('.lv-skill[data-skill=choose]').click();
    await page.waitForTimeout(300);
    const hrefs = await page.locator('#lv-grid .lv-lb h3 a').evaluateAll(a => a.map(x => x.getAttribute('href')));
    check(hrefs.length > 0 && hrefs.every(h => h.endsWith('?mode=mean_select')), `skill: cards open mean_select (${hrefs.slice(0, 2)})`);
    check(await page.locator('.lv-sp5.focus').count() > 0, 'skill: segment highlight');
    await page.screenshot({ path: `${output}/library-d-light-skill.png` });
    await page.reload(); await page.waitForSelector('.lv-lc');
    check(await page.locator('.lv-skill[data-skill=choose][aria-pressed=true]').count() === 1, 'skill: persisted');
    await page.locator('.lv-skill-note button').click();
    check(await page.locator('.lv-skill[aria-pressed=true]').count() === 0, 'skill: cleared');

    // search with "/" and diacritic/punctuation insensitive match
    await page.locator('h1').click();
    await page.keyboard.press('/');
    check(await page.evaluate(() => document.activeElement?.matches('.lv-search input')), 'search: / focuses');
    await page.keyboard.type('hoi dap');
    await page.waitForTimeout(250);
    const titles = await page.locator('#lv-grid .lv-lb h3').allTextContents();
    check(titles.length === 3 && titles.every(t => /Hỏi & Đáp/.test(t)), `search: hoi dap (${titles.length})`);
    await page.fill('.lv-search input', 'zzzzzz');
    check(await page.locator('.lv-empty:has-text("Không có bài nào khớp")').count() === 1, 'search: no-match state');
    await shot(page, 'library-d-light-nomatch');
    await page.locator('.lv-empty button').click();
    await page.waitForTimeout(200);

    // source chips + part + level + status
    await page.locator('.lv-src-chips .lv-chip:has-text("Podcast")').click();
    check(await page.locator('#lv-grid .lv-lc').count() === 2, 'filter: podcast');
    await page.locator('.lv-src-chips .lv-chip:has-text("Đề ETS")').click();
    await page.locator('.lv-fr2 .lv-chips[aria-label=Part] .lv-chip:has-text("3 ·")').click();
    check(await page.locator('#lv-grid .lv-lc').count() === 3, 'filter: ets part 3');
    await page.locator('.lv-diffseg button:has-text("Khó")').click();
    check(await page.locator('.lv-lc').count() === 0 || await page.locator('.lv-empty').count() === 1, 'filter: part3 hard none');
    await page.locator('.lv-link:has-text("Xóa tất cả")').click();
    await page.locator('.lv-fr2 .lv-chips[aria-label="Trạng thái học"] .lv-chip:has-text("Cần ôn")').click();
    check(await page.locator('#lv-grid .lv-lc').count() === 1, 'filter: review (ets only)');
    await page.locator('.lv-pillx button').first().click();

    // part card filters grid
    await page.locator('.lv-part[data-part="2"]').click();
    await page.waitForTimeout(200);
    check(await page.locator('#lv-grid .lv-lc').count() === 3, 'part card filters grid');
    await page.locator('.lv-part[data-part="2"]').click();

    // views
    await page.locator('.lv-vseg button[aria-label="Danh sách"]').click();
    check(await page.locator('.lv-lr').count() > 0, 'view: list');
    await shot(page, 'library-d-light-list');
    await page.locator('.lv-vseg button[aria-label="Theo độ khó"]').click();
    check(await page.locator('.lv-col-h').count() === 3, 'view: level board');
    await shot(page, 'library-d-light-level');
    await page.locator('.lv-vseg button[aria-label="Lưới"]').click();

    // paging
    await page.locator('.lv-src-chips .lv-chip:has-text("Tất cả")').click();
    check(await page.locator('#lv-grid .lv-lc').count() === 12 && await page.locator('.lv-more button').count() === 1, 'paging: 12 + more');
    await page.locator('.lv-more button').click();
    check(await page.locator('#lv-grid .lv-lc').count() === sets.length, 'paging: all after more');

    // save toggle
    const bm = page.locator('#lv-grid .lv-lc').first().locator('button[aria-label="Lưu bài"]');
    await bm.click();
    check(await page.locator('#lv-grid .lv-lc').first().locator('button[aria-label="Bỏ lưu bài"]').count() === 1, 'save toggles');

    // notes sheet (global + per card), with exit animation
    await page.locator('button[aria-label="Ghi chú của tôi"]').click();
    await page.waitForSelector('[role=dialog]:not([aria-hidden])');
    await page.waitForTimeout(500);
    check(await page.locator('[role=dialog]:not([aria-hidden]) .lv-note').count() >= 1, 'notes sheet lists notes');
    await page.screenshot({ path: `${output}/library-d-light-notes.png` });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    const midExit = await page.locator('[role=dialog]:not([aria-hidden])').count();
    await page.waitForTimeout(600);
    check(await page.locator('[role=dialog]:not([aria-hidden])').count() === 0, `notes sheet closes (mid-exit=${midExit})`);
    await page.locator('#lv-grid .lv-lc button[aria-label^="Ghi chú"]').first().click();
    await page.waitForSelector('[role=dialog]:not([aria-hidden]) form');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
  }
  if (name === 'd-dark') {
    await page.locator('.lv-skill[data-skill=shadowing]').click();
    await page.waitForTimeout(300);
    await page.locator('.lv-vseg button[aria-label="Theo độ khó"]').click();
    await shot(page, 'library-d-dark-level');
  }
  if (mobile && name === 'm-light') {
    await page.locator('.lv-fbar .lv-btn.lv-m-only').click();
    await page.waitForSelector('[role=dialog]:not([aria-hidden])');
    await page.waitForTimeout(500);
    await page.locator('[role=dialog]:not([aria-hidden]) .lv-chip:has-text("Đang học")').click();
    check((await page.locator('[role=dialog]:not([aria-hidden]) .lv-btn.primary').textContent()).includes('Xem'), 'filter sheet foot');
    await page.screenshot({ path: `${output}/library-m-light-filters.png` });
    await page.locator('[role=dialog]:not([aria-hidden]) .lv-btn.primary').click();
    await page.waitForTimeout(600);
    check(await page.locator('[role=dialog]:not([aria-hidden])').count() === 0, 'filter sheet closes');
    check(await page.locator('.lv-fbar .lv-btn.lv-m-only .lv-badge').count() === 1, 'filter badge');
    await page.locator('.lv-vseg button[aria-label="Theo độ khó"]').click();
    if (process.env.DEBUG_OVERFLOW) console.log(await page.evaluate(() => { const m=document.querySelector('main'); const w=m.clientWidth; return [m.scrollWidth,w,...[...m.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>window.innerWidth+1 && !e.closest('.lv-rail,.lv-skills,.lv-chips')).slice(0,6).map(e=>e.className.toString().slice(0,50)+' '+Math.round(e.getBoundingClientRect().right))]; }));
    check(!(await overflowOf(page)), 'm: level board no overflow');
    await page.locator('.lv-vseg button[aria-label="Danh sách"]').click();
    check(!(await overflowOf(page)), 'm: list no overflow');
    await page.locator('button[aria-label="Ghi chú của tôi"]').click();
    await page.waitForSelector('[role=dialog]:not([aria-hidden])'); await page.waitForTimeout(500);
    await page.screenshot({ path: `${output}/library-m-light-notes.png` });
  }
  check(errors.length === 0, `${name}: console errors ${errors.join(' | ')}`);
  report.push(`${name}: overflowX=${ov} errors=${errors.length}`);
  await context.close();
}

// states
{
  const { context, page } = await open({ viewport: { width: 1280, height: 900 }, state: 'loading' });
  check(await page.locator('.boneyard-bone').count() > 0, 'loading: skeletons');
  await shot(page, 'library-d-light-loading');
  await context.close();
}
{
  const { context, page, errors } = await open({ viewport: { width: 390, height: 844 }, empty: true });
  check(await page.locator('.lv-empty:has-text("Chưa có bài luyện nghe nào")').count() === 1, 'empty state');
  await shot(page, 'library-m-light-empty');
  check(errors.length === 0, `empty errors ${errors}`);
  await context.close();
}
{
  const { context, page, errors } = await open({ viewport: { width: 1280, height: 900 }, newUser: true });
  check(await page.locator('.lv-eyebrow:has-text("Bắt đầu từ đây")').count() === 1, 'new user hero');
  check(await page.locator('#lv-review').count() === 0, 'new user: no review rail');
  await shot(page, 'library-d-light-new');
  check(errors.length === 0, `new errors ${errors}`);
  await context.close();
}
{
  // first-visit coach marks: 3 steps, closes with exit animation, remembered
  const { context, page, errors } = await open({ viewport: { width: 1280, height: 900 }, coach: true });
  await page.waitForSelector('[role=dialog][aria-labelledby]', { timeout: 5000 }).catch(() => {});
  const coachOpen = await page.locator('text=Tiếp tục đúng chỗ đã dừng').count();
  check(coachOpen === 1, 'coach: first step shows');
  await page.screenshot({ path: `${output}/library-d-light-coach.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  check(await page.locator('text=Tiếp tục đúng chỗ đã dừng').count() === 0, 'coach: closes');
  check(await page.evaluate(() => localStorage.getItem('toeic_coach_listening-library')) === 'done', 'coach: remembered');
  check(errors.length === 0, `coach errors ${errors}`);
  await context.close();
}
{
  // reduced motion
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await context.close();
}
await browser.close();
console.log(report.join('\n'));
if (fail.length) { console.error(`FAIL\n${fail.join('\n')}`); process.exit(1); }
console.log('OK');
