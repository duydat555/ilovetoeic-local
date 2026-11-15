// Timetable page in headless Chromium with a synthetic API. Run inside the frontend container: node tests/schedule-page.browser.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/schedule';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map(k => [k, true]));

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const monday = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
const day = (n) => { const d = new Date(monday); d.setDate(d.getDate() + n); return iso(d); };
const mk = (id, n, startTime, minutes, activity, label, title, extra = {}) => ({
  id, planId: 1, date: day(n), startTime, minutes, activity, activityLabel: label, part: null, level: null, title, note: '',
  status: 'planned', autoCompleted: false, link: '/practice-by-level?part=5&level=2', ...extra });
const sessions = [
  mk(1, 0, '19:00', 30, 'practice_level', 'Luyện theo Level', 'Luyện Part 5 - Level 2', { part: 5, level: 2, status: 'done', autoCompleted: true }),
  mk(2, 1, '07:00', 20, 'vocabulary', 'Từ vựng', 'Ôn 20 từ vựng văn phòng'),
  mk(3, 1, '19:30', 45, 'listening', 'Luyện nghe', 'Nghe Part 3 hội thoại ngắn'),
  mk(4, 2, '20:00', 30, 'flashcards', 'Thẻ ôn câu sai', 'Ôn thẻ câu sai', { status: 'skipped' }),
  mk(5, 3, '19:00', 60, 'mock_test', 'Thi thử', 'Thi thử mini 50 câu'),
  mk(6, 4, '19:00', 30, 'speaking', 'Luyện nói', 'Luyện nói chủ đề công việc'),
  mk(7, 5, '09:00', 90, 'grammar', 'Ngữ pháp', 'Ngữ pháp: thì hiện tại hoàn thành và câu điều kiện'),
];
const week = (empty = false) => ({ start: day(0), end: day(6), sessions: empty ? [] : sessions,
  completion: { done: 1, total: 7, rate: 0.14 }, suggestAdjust: !empty,
  activePlan: empty ? null : { id: 1, title: 'Kế hoạch 800 TOEIC trong 8 tuần', goal: '800', summary: 'Tập trung Part 5, 6 và nghe Part 3-4 mỗi tối, cuối tuần thi thử.', startDate: day(0), endDate: day(27), source: 'ai' } });

async function open({ viewport, dark = false, empty = false }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.addInitScript((d) => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
    if (d) localStorage.setItem('theme', 'dark');
  }, dark);
  await context.route('**/api/v1/**', r => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await context.route('**/api/v1/auth/me', r => r.fulfill({ json: { user: { id: 'u1', name: 'Học viên', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', r => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/schedule/week**', r => r.fulfill({ json: week(empty) }));
  await context.route('**/api/v1/schedule/adjust', r => r.fulfill({ json: { weekStart: day(7), summary: 'Tuần trước bạn học ít vào giữa tuần, nên mình dời và rút ngắn vài buổi.', changes: [
    { action: 'move', sessionId: 2, before: { date: day(1), startTime: '07:00', minutes: 20, activity: 'vocabulary', part: null, level: null, title: 'Ôn 20 từ vựng', note: '' }, after: { date: day(1), startTime: '12:00', minutes: 20, activity: 'vocabulary', part: null, level: null, title: 'Ôn 20 từ vựng', note: '' }, reason: 'Bạn thường học vào buổi trưa.' },
    { action: 'shorten', sessionId: 3, before: { date: day(1), startTime: '19:30', minutes: 45, activity: 'listening', part: null, level: null, title: 'Nghe Part 3', note: '' }, after: { date: day(1), startTime: '19:30', minutes: 30, activity: 'listening', part: null, level: null, title: 'Nghe Part 3', note: '' }, reason: 'Buổi dài dễ bị bỏ dở.' },
  ] } }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${origin}/schedule`);
  await page.waitForSelector('h1:has-text("Thời khóa biểu")', { timeout: 20000 });
  await page.waitForTimeout(800);
  return { context, page, errors };
}

const report = [];
for (const [name, viewport, dark, empty] of [
  ['desktop-light', { width: 1280, height: 900 }, false, false], ['desktop-dark', { width: 1280, height: 900 }, true, false],
  ['mobile-light', { width: 390, height: 844 }, false, false], ['mobile-dark', { width: 390, height: 844 }, true, false],
  ['empty-mobile', { width: 390, height: 844 }, false, true],
]) {
  const { context, page, errors } = await open({ viewport, dark, empty });
  await page.screenshot({ path: `${output}/schedule-${name}.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  report.push(`${name}: overflowX=${overflow} errors=${errors.length} ${errors.join(' | ')}`);
  if (name === 'desktop-light') {
    await page.click('text=Ôn 20 từ vựng văn phòng');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${output}/schedule-detail.png` });
    await page.keyboard.press('Escape');
    await page.click('button:has-text("Thêm buổi học")');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${output}/schedule-form.png` });
    await page.keyboard.press('Escape');
    await page.click('button:has-text("Nhờ AI điều chỉnh")');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${output}/schedule-adjust.png` });
  }
  if (name === 'mobile-light') {
    await page.click('text=Thêm buổi học');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${output}/schedule-form-mobile.png` });
  }
  await context.close();
}
console.log(report.join('\n'));
await browser.close();
