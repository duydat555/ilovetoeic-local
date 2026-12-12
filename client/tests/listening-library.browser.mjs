// Listening / Shadowing library in headless Chromium with a synthetic API. Run inside the frontend container:
//   node tests/listening-library.browser.mjs   (SHOT_DIR, CHROMIUM_PATH, APP_ORIGIN optional)
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/listening-library';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map(k => [k, true]));

const topics = [['c-office', 'Công sở'], ['c-interview', 'Phỏng vấn'], ['c-travel', 'Du lịch'], ['ets-2026', 'ETS 2026']];
const titles = [
  ['Họp nhóm hàng tuần: lên lịch và báo cáo', 0, 'medium', 14, 40, 0, true],
  ['Phỏng vấn xin việc: giới thiệu bản thân', 1, 'medium', 18, 55, 20, true],
  ['Đặt phòng khách sạn qua điện thoại', 2, 'easy', 12, 100, 100, true],
  ['Trả lời khách hàng khiếu nại', 0, 'hard', 22, 0, 0, true],
  ['Thuyết trình kết quả kinh doanh quý', 0, 'hard', 26, 0, 0, false],
  ['Hỏi đường và đi lại ở sân bay', 2, 'easy', 13, 20, 0, true],
  ['Câu hỏi phỏng vấn thường gặp', 1, 'medium', 24, 0, 0, true],
  ['Part 3 hội thoại - Test 1', 3, 'medium', 13, 0, 0, false],
];
const iso = (n) => new Date(Date.now() - n * 3600e3).toISOString();
const sets = titles.map(([title, c, difficulty, sentenceCount, shadow, dict, hasVideo], i) => ({
  id: i === 7 ? 'set-ets-t1-p3' : `lesson-${i}`, categoryId: topics[c][0], categoryName: topics[c][1], title, description: '', part: i === 7 ? 'Part 3' : 'Part 1',
  difficulty, difficultyLevel: 3, audioUrl: '', isPro: false, isLocked: false, hasVideo, videoSourceType: 'youtube', coverImage: '',
  sentenceCount, orderIndex: i, completionRate: dict, lastSentenceIndex: Math.floor(sentenceCount * dict / 100), progressStatus: 'not_started',
  notesCount: i === 0 ? 3 : 0, lastStudiedAt: dict ? iso(5 + i) : null,
  shadowingRate: shadow, shadowingSentenceIndex: Math.floor(sentenceCount * shadow / 100), shadowingLastStudiedAt: shadow ? iso(i + 1) : null,
}));
const inProgress = sets.filter(s => (s.shadowingRate > 0 && s.shadowingRate < 100) || (s.completionRate > 0 && s.completionRate < 100));

async function open({ viewport, dark = false, empty = false }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.addInitScript((d) => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
    localStorage.setItem('toeic_master_theme', d ? 'dark' : 'light');
  }, dark);
  await context.route('**/api/v1/**', r => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await context.route('**/api/v1/auth/me', r => r.fulfill({ json: { user: { id: 'u1', name: 'Học viên', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', r => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/listening/categories', r => r.fulfill({ json: { categories: topics.map(([id, name], i) => ({ id, name, order_index: i, set_count: sets.filter(s => s.categoryId === id).length })) } }));
  await context.route('**/api/v1/listening/tests-summary**', r => r.fulfill({ json: { success: true, year: 2026, tests: [{ testNumber: 1, title: 'Test 01', year: 2026, setCount: 4, sentenceCount: 100, partCounts: {}, completedSets: 1, completionRate: 25 }] } }));
  await context.route('**/api/v1/listening/mix-random**', r => r.fulfill({ json: { success: true, total: 2, videoCount: 2, audioCount: 0, sets: sets.slice(2, 4) } }));
  await context.route('**/api/v1/listening/sets?**', r => {
    const url = new URL(r.request().url());
    const list = empty ? [] : url.searchParams.get('continue_only') ? inProgress : sets;
    return r.fulfill({ json: { success: true, total: list.length, page: 1, pageSize: 100, totalPages: 1, sets: list } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${origin}/listening`);
  await page.waitForSelector('h1:has-text("Thư viện luyện nghe")', { timeout: 20000 });
  await page.waitForTimeout(1200);
  return { context, page, errors };
}

const fail = [];
const check = (cond, msg) => { if (!cond) fail.push(msg); };
const report = [];
for (const [name, viewport, dark] of [
  ['d-light', { width: 1280, height: 900 }, false], ['d-dark', { width: 1280, height: 900 }, true],
  ['m-light', { width: 390, height: 844 }, false], ['m-dark', { width: 390, height: 844 }, true],
]) {
  const { context, page, errors } = await open({ viewport, dark });
  await page.screenshot({ path: `${output}/library-${name}.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, `${name}: horizontal overflow`);
  check(errors.length === 0, `${name}: console errors ${errors.join(' | ')}`);
  report.push(`${name}: overflowX=${overflow} errors=${errors.length}`);
  if (name === 'd-light') {
    check(await page.locator('#tour-ls-grid article').count() === sets.length, 'all cards rendered');
    check((await page.locator('a[href$="?mode=shadowing"]').count()) > 0 && (await page.locator('a[href$="?mode=dictation"]').count()) > 0, 'both links');
    await page.fill('input[type=search]', 'phong van');
    await page.waitForTimeout(200);
    check(await page.locator('#tour-ls-grid article').count() === 2, 'search filters to 2');
    await page.fill('input[type=search]', '');
    await page.click('[aria-label="Độ khó"] button:text-is("Khó")');
    await page.waitForTimeout(200);
    check(await page.locator('#tour-ls-grid article').count() === 2, 'level hard filters to 2');
    await page.click('[aria-label="Chủ đề"] button:text-is("ETS 2026")');
    await page.waitForTimeout(200);
    check(await page.locator('#tour-ls-grid article').count() === 0, 'hard + ETS is empty');
    await page.screenshot({ path: `${output}/library-${name}-empty.png`, fullPage: true });
    await page.click('button:has-text("Xóa bộ lọc")');
    await page.click('[aria-label="Chủ đề"] button:text-is("Phỏng vấn")');
    await page.waitForTimeout(1000);
    check(await page.locator('#tour-ls-grid article').count() === 2, 'topic filters to 2');
    await page.screenshot({ path: `${output}/library-${name}-filtered.png`, fullPage: true });
    await page.click('button:has-text("Tổng quan độ khó")');
    await page.waitForTimeout(500);
    check(await page.locator('#tour-ls-grid').count() === 0, 'difficulty view hides grid');
    await page.keyboard.press('Tab');
  }
  if (name === 'm-light') {
    // keyboard: first card title link is focusable and navigates
    await page.locator('#tour-ls-grid article a').first().focus();
    check(await page.evaluate(() => document.activeElement?.getAttribute('href')?.includes('mode=shadowing')), 'card link focusable');
  }
  await context.close();
}
{
  const { context, page, errors } = await open({ viewport: { width: 390, height: 844 }, empty: true });
  await page.screenshot({ path: `${output}/library-m-light-nodata.png`, fullPage: true });
  check(await page.locator('text=Chưa có bài học nào').count() === 1, 'empty state shown');
  check(errors.length === 0, `empty: errors ${errors.join(' | ')}`);
  await context.close();
}
await browser.close();
console.log(report.join('\n'));
if (fail.length) { console.error('FAIL:\n' + fail.join('\n')); process.exit(1); }
console.log('listening library browser checks passed');
