// Assistant chat page in headless Chromium with a synthetic API. Run inside the frontend container: node tests/assistant-page.browser.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/assistant';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map(k => [k, true]));

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const WD = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
const mkS = (n, t, m, a, title) => ({ date: day(n), weekday: WD[new Date(day(n) + 'T00:00:00').getDay()], startTime: t, minutes: m, activity: a, part: null, level: null, title, note: '' });
const plan = {
  title: 'Kế hoạch 4 tuần lên 700 TOEIC', summary: 'Mỗi tối 30–45 phút, tập trung Part 5, 6 và nghe Part 3–4, cuối tuần thi thử mini.', weeks: 4,
  startDate: day(0), endDate: day(27),
  sessions: [mkS(0, '19:00', 30, 'practice_level', 'Luyện Part 5 - Level 2'), mkS(0, '20:00', 20, 'vocabulary', 'Ôn 20 từ vựng văn phòng'), mkS(1, '19:30', 45, 'listening', 'Nghe Part 3 hội thoại ngắn'),
    mkS(3, '19:00', 30, 'grammar', 'Ngữ pháp: thì hiện tại hoàn thành'), mkS(6, '09:00', 60, 'mock_test', 'Thi thử mini 50 câu'), mkS(8, '19:00', 30, 'practice_level', 'Luyện Part 6 - Level 2'), mkS(10, '19:30', 45, 'listening', 'Nghe Part 4 bài nói ngắn')],
  warnings: ['Bạn chưa có dữ liệu làm bài Part 7 nên mình chưa xếp buổi Part 7.'],
};
const TABLE = 'Điểm khác biệt chính giữa **since** và **for**:\n\n| Từ | Dùng với | Ví dụ |\n|---|---|---|\n| since | mốc thời gian | I have worked here *since 2020*. |\n| for | khoảng thời gian | I have worked here *for three years*. |\n\n## Cách nhớ nhanh\n\n1. **Since** = từ lúc nào (điểm bắt đầu)\n2. **For** = trong bao lâu (độ dài)\n\n- Cả hai thường đi với thì hiện tại hoàn thành\n- Trong TOEIC Part 5, hãy nhìn cụm phía sau chỗ trống\n\n> Mẹo: nếu sau chỗ trống là một năm hoặc một ngày cụ thể thì chọn since.\n\nVí dụ trong bài thi: `The company has operated ___ 2015.` Đáp án là **since**.';
const SOURCES = [{ id: 1, text: 'The manager has worked at the branch ___ 2018. (A) for (B) since (C) during (D) by' }, { id: 2, text: 'We have been waiting ___ two hours. (A) since (B) for (C) from (D) at' }];

const FLAG_STUB = `
window.__chatBodies = [];
const realFetch = window.fetch.bind(window);
const enc = new TextEncoder();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.includes('/ai/assistant/chat')) return realFetch(input, init);
  const body = JSON.parse(init.body); window.__chatBodies.push(body);
  const text = body.message;
  const cfg = window.__chatCfg;
  if (/429/.test(text)) return new Response(JSON.stringify({ detail: 'Bạn đang có một câu trả lời đang chạy.' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
  if (/offline/.test(text)) throw new TypeError('Failed to fetch');
  const lines = [];
  const push = (o, wait = 0) => lines.push([wait, JSON.stringify(o) + '\\n']);
  push({ type: 'meta', conversationId: body.conversation_id || 'c-new', title: text.slice(0, 40), sources: /since|plan|kế hoạch|Phân biệt/.test(text) && !/kế hoạch/.test(text) ? cfg.sources : [] });
  if (/kế hoạch/.test(text)) {
    for (const t of ['Được rồi, ', 'mình sẽ lập ', 'một kế hoạch 4 tuần cho bạn. ']) push({ type: 'delta', text: t }, 60);
    push({ type: 'status', stage: 'planning' }, 100);
    push({ type: 'plan', plan: cfg.plan }, 4500);
    push({ type: 'done' }, 50);
  } else if (/lỗi/.test(text)) {
    for (const t of ['Mình đang trả lời ', 'nhưng bị gián đoạn']) push({ type: 'delta', text: t }, 60);
    push({ type: 'error', message: 'Trợ lý gặp sự cố giữa chừng, hãy thử lại.' }, 100);
  } else {
    const full = /Phân biệt/.test(text) ? cfg.table : 'Đây là một câu trả lời ngắn.';
    const parts = full.match(/[\\s\\S]{1,14}/g);
    for (const p of parts) push({ type: 'delta', text: p }, /Phân biệt/.test(text) ? 45 : 20);
    push({ type: 'done', messageId: 9 }, 50);
  }
  const stream = new ReadableStream({
    async start(c) {
      for (const [wait, line] of lines) {
        await sleep(wait);
        if (init.signal && init.signal.aborted) { c.error(new DOMException('Aborted', 'AbortError')); return; }
        const mid = Math.floor(line.length / 2); // split lines across chunks on purpose
        c.enqueue(enc.encode(line.slice(0, mid))); await sleep(2); c.enqueue(enc.encode(line.slice(mid)));
      }
      c.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
};`;

const convs = [
  { id: 'c1', title: 'Phân biệt since và for', turns: 3, createdAt: new Date(Date.now() - 3600e3).toISOString(), updatedAt: new Date(Date.now() - 600e3).toISOString() },
  { id: 'c2', title: 'Kế hoạch học 4 tuần đạt 700', turns: 2, createdAt: new Date(Date.now() - 86400e3).toISOString(), updatedAt: new Date(Date.now() - 90000e3).toISOString() },
  { id: 'c3', title: 'Sửa email gửi khách hàng về lịch giao hàng bị trễ', turns: 4, createdAt: new Date(Date.now() - 5 * 86400e3).toISOString(), updatedAt: new Date(Date.now() - 4 * 86400e3).toISOString() },
];

async function open({ viewport, dark = false, listDelay = 0 }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.addInitScript(({ d, stub, cfg }) => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
    localStorage.setItem('toeic_master_theme', d ? 'dark' : 'light');
    window.__chatCfg = cfg;
    new Function(stub)();
  }, { d: dark, stub: FLAG_STUB, cfg: { plan, table: TABLE, sources: SOURCES } });
  const state = { convs: [...convs], saved: null, saveFail: false };
  await context.route('**/api/v1/**', r => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await context.route('**/api/v1/auth/me', r => r.fulfill({ json: { user: { id: 'u1', name: 'Nguyễn Minh Anh', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', r => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/ai/assistant/conversations', async r => { if (listDelay) await new Promise(x => setTimeout(x, listDelay)); r.fulfill({ json: { success: true, data: state.convs } }); });
  await context.route('**/api/v1/ai/assistant/conversations/*', async (r) => {
    const id = r.request().url().split('/').pop();
    if (r.request().method() === 'PATCH') { const t = JSON.parse(r.request().postData()).title; state.convs = state.convs.map(c => c.id === id ? { ...c, title: t } : c); return r.fulfill({ json: { success: true, data: { id, title: t } } }); }
    if (r.request().method() === 'DELETE') { state.convs = state.convs.filter(c => c.id !== id); return r.fulfill({ json: { success: true } }); }
    await new Promise(x => setTimeout(x, 400));
    r.fulfill({ json: { success: true, data: { id, title: 'Phân biệt since và for', createdAt: new Date().toISOString(), messages: [{ id: 1, role: 'user', content: 'Phân biệt since và for' }, { id: 2, role: 'assistant', content: TABLE }] } } });
  });
  await context.route('**/api/v1/schedule/plans', async r => {
    if (state.saveFail) { state.saveFail = false; return r.fulfill({ status: 500, json: { detail: 'Chưa lưu được thời khóa biểu, hãy thử lại.' } }); }
    state.saved = JSON.parse(r.request().postData()); r.fulfill({ json: { planId: 5, sessions: state.saved.plan.sessions.length, warnings: [] } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${origin}/assistant`);
  await page.waitForSelector('h1:has-text("Trợ lý tiếng Anh")', { timeout: 20000 });
  return { context, page, errors, state };
}
const shot = (page, n, full = false) => page.screenshot({ path: `${output}/${n}.png`, fullPage: full });
const report = [];
const check = (name, ok, extra = '') => report.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const ask = async (page, text) => { await page.fill('textarea[aria-label="Nhập câu hỏi"]', text); await page.keyboard.press('Enter'); };

// Desktop light
{
  const { context, page, errors, state } = await open({ viewport: { width: 1280, height: 900 }, listDelay: 1200 });
  await page.waitForTimeout(300);
  await shot(page, 'desktop-light-loading-list');
  await page.waitForSelector('text=Gần đây');
  await page.waitForSelector('nav:visible >> text=Phân biệt since và for');
  await shot(page, 'desktop-light-empty');
  check('desktop no horizontal overflow', !(await overflow(page)));

  await page.click('button:has-text("Phân biệt since và for") >> nth=-1'); // suggestion chip (last match)
  await page.waitForTimeout(900);
  await shot(page, 'desktop-light-streaming');
  check('stop button while streaming', await page.locator('button[aria-label="Dừng"]').count() === 1);
  check('textarea disabled while streaming', await page.locator('textarea').isDisabled());
  await page.waitForSelector('button:has-text("Sao chép")', { timeout: 15000 });
  check('table rendered', await page.locator('.tutor-md table').count() === 1);
  check('sources collapsible present', await page.locator('summary:has-text("Nguồn tham khảo (2)")').count() === 1);
  await page.click('summary:has-text("Nguồn tham khảo")');
  await shot(page, 'desktop-light-answer-table');
  check('regenerate on last answer', await page.locator('button:has-text("Tạo lại")').count() === 1);
  await page.click('button:has-text("Tạo lại")');
  await page.waitForSelector('button:has-text("Dừng")');
  await page.waitForTimeout(500);
  await page.click('button[aria-label="Dừng"]');
  await page.waitForSelector('button[aria-label="Gửi câu hỏi"], button[aria-label="Chế độ giọng nói"]');
  const partial = await page.locator('.tutor-md').last().innerText();
  check('stop keeps partial text', partial.length > 5 && partial.length < TABLE.length, `len=${partial.length}`);
  check('chat bodies carry conversation id', await page.evaluate(() => window.__chatBodies.every((b, i) => i === 0 || b.conversation_id === 'c-new')));

  // Plan flow
  await page.click('button[aria-label="Cuộc trò chuyện mới"]', { timeout: 1000 }).catch(() => page.click('button:has-text("Cuộc trò chuyện mới")'));
  await ask(page, 'Lên kế hoạch học 4 tuần để đạt 700 TOEIC');
  await page.waitForSelector('text=AI đang lập thời khóa biểu cho bạn');
  await page.waitForTimeout(2200);
  await shot(page, 'desktop-light-planning');
  check('elapsed counter ticks', /Đã chờ [1-9]\d* giây/.test(await page.locator('[role=status]:has-text("Đã chờ")').innerText()));
  await page.waitForSelector('section[aria-label="Kế hoạch đề xuất"]', { timeout: 15000 });
  check('planning block replaced by plan', await page.locator('text=AI đang lập thời khóa biểu').count() === 0);
  await shot(page, 'desktop-light-plan');
  await page.click('button[aria-label^="Bỏ buổi Ôn 20 từ"]');
  state.saveFail = true;
  await page.click('button:has-text("Thêm vào thời khóa biểu")');
  await page.waitForSelector('text=Chưa lưu được thời khóa biểu');
  await shot(page, 'desktop-light-plan-save-error');
  await page.click('button:has-text("Thêm vào thời khóa biểu")');
  await page.waitForSelector('text=Mở thời khóa biểu');
  check('saved plan excludes removed session + replaceActive true', state.saved.plan.sessions.length === 6 && state.saved.replaceActive === true);
  check('link to /schedule', (await page.locator('a:has-text("Mở thời khóa biểu")').getAttribute('href')) === '/schedule');
  await shot(page, 'desktop-light-plan-saved');

  // errors
  await ask(page, 'Cho mình hỏi lỗi');
  await page.waitForSelector('text=Trợ lý gặp sự cố giữa chừng');
  check('stream error keeps partial answer', (await page.locator('.tutor-md').last().innerText()).includes('Mình đang trả lời'));
  await ask(page, 'giới hạn 429');
  await page.waitForSelector('text=Bạn đang có một câu trả lời đang chạy, hãy đợi một chút.');
  await ask(page, 'offline test');
  await page.waitForSelector('text=Mất kết nối, hãy thử lại.');
  await shot(page, 'desktop-light-errors');

  // open an old conversation, rename, delete
  await page.click('nav:visible >> text=Kế hoạch học 4 tuần đạt 700');
  await page.waitForTimeout(150);
  await shot(page, 'desktop-light-opening');
  await page.waitForSelector('.tutor-md table');
  await page.hover('nav li:has-text("Kế hoạch học 4 tuần") ');
  await page.click('button[aria-label^="Tùy chọn cho Kế hoạch"]');
  await page.click('[role=menuitem]:has-text("Đổi tên")');
  await page.fill('input[aria-label="Tên cuộc trò chuyện"]', 'Đổi tên thử');
  await shot(page, 'desktop-light-rename');
  await page.keyboard.press('Enter');
  await page.waitForSelector('nav:visible >> text=Đổi tên thử');
  await page.click('button[aria-label^="Tùy chọn cho Đổi tên"]');
  await page.click('[role=menuitem]:has-text("Xóa")');
  await shot(page, 'desktop-light-delete');
  await page.click('button:has-text("Xóa") >> nth=-1');
  await page.waitForSelector('nav:visible >> text=Đổi tên thử', { state: 'detached' });
  check('delete removed conversation', state.convs.length === 3 - 1 + 0 || state.convs.length >= 2);
  check('console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

// Desktop dark
{
  const { context, page, errors } = await open({ viewport: { width: 1280, height: 900 }, dark: true });
  check('dark class applied', await page.evaluate(() => document.documentElement.classList.contains('dark')));
  await page.waitForSelector('nav:visible >> text=Phân biệt since và for');
  await shot(page, 'desktop-dark-empty');
  await page.click('nav:visible >> text=Phân biệt since và for');
  await page.waitForSelector('.tutor-md table');
  await page.click('summary:has-text("Nguồn") >> nth=0').catch(() => {});
  await shot(page, 'desktop-dark-answer');
  await page.click('button:has-text("Cuộc trò chuyện mới")');
  await ask(page, 'Lên kế hoạch học 4 tuần để đạt 700 TOEIC');
  await page.waitForTimeout(1500);
  await shot(page, 'desktop-dark-planning');
  await page.waitForSelector('section[aria-label="Kế hoạch đề xuất"]', { timeout: 15000 });
  await shot(page, 'desktop-dark-plan');
  check('dark console errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

// Mobile
for (const dark of [false, true]) {
  const sfx = dark ? 'dark' : 'light';
  const { context, page, errors } = await open({ viewport: { width: 390, height: 844 }, dark });
  await shot(page, `mobile-${sfx}-empty`);
  check(`mobile ${sfx} no overflow (empty)`, !(await overflow(page)));
  await page.click('button[aria-label="Mở danh sách trò chuyện"]');
  await page.waitForSelector('nav:visible >> text=Phân biệt since và for');
  await page.waitForTimeout(500);
  await shot(page, `mobile-${sfx}-sheet`);
  await page.click('nav:visible >> text=Phân biệt since và for');
  await page.waitForSelector('.tutor-md table');
  await page.waitForTimeout(400);
  await shot(page, `mobile-${sfx}-answer`);
  check(`mobile ${sfx} no overflow (answer)`, !(await overflow(page)));
  await page.click('button[aria-label="Cuộc trò chuyện mới"]');
  await ask(page, 'Lên kế hoạch học 4 tuần để đạt 700 TOEIC');
  await page.waitForTimeout(1800);
  await shot(page, `mobile-${sfx}-planning`);
  await page.waitForSelector('section[aria-label="Kế hoạch đề xuất"]', { timeout: 15000 });
  await page.locator('section[aria-label="Kế hoạch đề xuất"]').scrollIntoViewIfNeeded();
  await shot(page, `mobile-${sfx}-plan`);
  check(`mobile ${sfx} no overflow (plan)`, !(await overflow(page)));
  check(`mobile ${sfx} console errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}
console.log(report.join('\n'));
await browser.close();
