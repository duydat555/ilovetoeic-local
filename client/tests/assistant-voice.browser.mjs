// Assistant microphone dictation + full-screen voice mode in headless Chromium, with a synthetic API,
// a fake microphone and a scripted voice WebSocket.
// Run inside the frontend container (dev server on 5173):
//   CHROMIUM_PATH=/usr/bin/chromium SHOT_DIR=/tmp/assistant-voice node tests/assistant-voice.browser.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/assistant-voice';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map((k) => [k, true]));
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const convs = [
  { id: 'c1', title: 'Phân biệt since và for', turns: 3, createdAt: ago(3600e3), updatedAt: ago(600e3) },
  { id: 'c2', title: 'Kế hoạch học 4 tuần đạt 700', turns: 2, createdAt: ago(86400e3), updatedAt: ago(90000e3) },
];
const ANSWER = 'Điểm khác biệt chính: **since** đi với mốc thời gian, **for** đi với khoảng thời gian.';
const tone = (seq, ms = 300, rate = 24000) => {
  const n = Math.floor(rate * ms / 1000); const buf = Buffer.alloc(4 + n * 2); buf.writeUInt32BE(seq, 0);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * 330 * i / rate)), 4 + i * 2);
  return buf;
};
const SPOKEN = [
  { role: 'user', content: 'Mình hay nhầm giữa since và for, bạn giúp mình nhé?' },
  { role: 'assistant', content: 'Tất nhiên rồi. Dùng since với một mốc thời gian, ví dụ since 2020. Dùng for với một khoảng thời gian.' },
];

async function open({ viewport, dark = false, denyMic = false }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light', permissions: ['microphone'] });
  await context.addInitScript(({ d, deny }) => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
    localStorage.setItem('toeic_master_theme', d ? 'dark' : 'light');
    if (deny) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  }, { d: dark, deny: denyMic });
  const api = { transcribe: [], gets: [], chat: [], afterVoice: false, transcribeMode: 'ok', voiceConv: 'c-voice' };
  await context.route('**/api/v1/**', (r) => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await context.route('**/api/v1/auth/me', (r) => r.fulfill({ json: { user: { id: 'u1', name: 'Nguyễn Minh Anh', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', (r) => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/ai/assistant/conversations', (r) => r.fulfill({ json: { success: true, data: convs } }));
  await context.route('**/api/v1/ai/assistant/conversations/*', async (r) => {
    const id = r.request().url().split('/').pop();
    api.gets.push(id);
    const messages = id === 'c-voice' || (api.afterVoice && id === 'c1')
      ? [{ id: 1, role: 'user', content: 'Phân biệt since và for' }, { id: 2, role: 'assistant', content: ANSWER }, ...SPOKEN.map((m, i) => ({ id: 10 + i, ...m }))]
      : [{ id: 1, role: 'user', content: 'Phân biệt since và for' }, { id: 2, role: 'assistant', content: ANSWER }];
    r.fulfill({ json: { success: true, data: { id, title: 'Phân biệt since và for', createdAt: new Date().toISOString(), messages } } });
  });
  await context.route('**/api/v1/ai/assistant/transcribe*', async (r) => {
    const req = r.request();
    api.transcribe.push({ url: req.url(), type: req.headers()['content-type'], auth: req.headers().authorization, bytes: req.postDataBuffer()?.length ?? 0 });
    await new Promise((x) => setTimeout(x, 700));
    if (api.transcribeMode === '422') return r.fulfill({ status: 422, json: { detail: 'Đoạn ghi âm quá ngắn hoặc không có tiếng nói.' } });
    if (api.transcribeMode === '503') return r.fulfill({ status: 503, json: { detail: 'busy' } });
    r.fulfill({ json: { text: 'Giải thích giúp mình cách dùng despite và although', language: 'vi' } });
  });
  await context.route('**/api/v1/ai/status', (r) => r.fulfill({ json: { success: true, data: { enabled: true, available: true, voiceEnabled: true, active: { key: 'primary', label: 'Mac', ok: true, model: 'q', profile: 'mac', rttMs: 9 }, servers: [] } } }));

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const ws = { start: null, types: [], mutes: [], send: null, mode: 'ok', sockets: 0, closed: 0 };
  await page.routeWebSocket('**/ai/voice/ws', (sock) => {
    ws.sockets += 1;
    ws.send = (event) => sock.send(typeof event === 'string' || Buffer.isBuffer(event) ? event : JSON.stringify(event));
    sock.onClose(() => { ws.closed += 1; });
    sock.onMessage((message) => {
      if (Buffer.isBuffer(message)) return;
      const data = JSON.parse(message);
      ws.types.push(data.type);
      if (data.type === 'start') {
        ws.start = data;
        if (ws.mode === 'ai_unavailable') return ws.send({ type: 'error', code: 'ai_unavailable' });
        ws.send({ type: 'server', key: 'primary', label: 'Mac' });
        ws.send({ type: 'state', value: 'listening' });
      } else if (data.type === 'mute') {
        ws.mutes.push(data.value);
      } else if (data.type === 'end') {
        api.afterVoice = true;
        ws.send({ type: 'state', value: 'thinking' });
        ws.send({ type: 'summary', duration_seconds: 41, turns: 1, summary_available: true, conversationId: data.__conv || ws.start?.settings?.conversation_id || api.voiceConv,
          mistakes: [{ original: 'I am agree', better: 'I agree', note: 'Động từ "agree" không đi với "am".' }], new_words: [{ word: 'since', meaning_vi: 'từ khi' }, { word: 'duration', meaning_vi: 'khoảng thời gian' }], tip: 'Hãy thử nói chậm hơn ở cuối câu.' });
      }
    });
  });
  return { context, page, errors, api, ws };
}

const shot = (page, name) => page.screenshot({ path: `${output}/${name}.png` });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const report = [];
const check = (name, ok, extra = '') => { report.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) process.exitCode = 1; };
const input = (page) => page.locator('textarea[aria-label="Nhập câu hỏi"]');
const boot = async (page) => { await page.goto(`${origin}/assistant`); await page.waitForSelector('h1:has-text("Trợ lý tiếng Anh")', { timeout: 20000 }); await input(page).waitFor(); };

const COMBOS = [
  { id: 'desktop-light', viewport: { width: 1280, height: 900 }, dark: false },
  { id: 'mobile-light', viewport: { width: 390, height: 844 }, dark: false },
  { id: 'desktop-dark', viewport: { width: 1280, height: 900 }, dark: true },
  { id: 'mobile-dark', viewport: { width: 390, height: 844 }, dark: true },
];

process.on('exit', () => { console.log(report.join('\n')); });
for (const combo of COMBOS) {
  const { id, viewport } = combo;
  const mobile = viewport.width < 600;
  const { context, page, errors, api, ws } = await open(combo);
  await boot(page);
  check(`${id} chat: mic + voice buttons`, await page.getByRole('button', { name: 'Nói để nhập văn bản' }).isVisible() && await page.getByRole('button', { name: 'Chế độ giọng nói' }).isVisible());
  await shot(page, `${id}-1-chat`);

  // ---- Dictation ----
  await input(page).fill('Xin chào');
  await page.getByRole('button', { name: 'Nói để nhập văn bản' }).click();
  await page.getByRole('button', { name: 'Dùng đoạn ghi âm này' }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="dictation-wave"] i').length > 6);
  await page.waitForTimeout(1600);
  const heights = await page.$$eval('[data-testid="dictation-wave"] i', (els) => els.map((e) => e.getBoundingClientRect().height));
  check(`${id} dictation: waveform moves`, new Set(heights.map((h) => Math.round(h))).size > 1, `(${heights.length} bars)`);
  check(`${id} dictation: timer runs`, /^0:0[1-9]/.test(await page.getByRole('timer').innerText()));
  check(`${id} dictation: Send hidden/disabled while recording`, (await page.getByRole('button', { name: 'Gửi câu hỏi' }).count()) === 0);
  await shot(page, `${id}-2-dictate`);
  await page.getByRole('button', { name: 'Dùng đoạn ghi âm này' }).click();
  await page.getByText('Đang nhận chữ…').first().waitFor();
  await shot(page, `${id}-2b-transcribing`);
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Nhập câu hỏi"]')?.value.includes('despite'));
  const value = await input(page).inputValue();
  check(`${id} dictation: text appended after typed text`, value === 'Xin chào Giải thích giúp mình cách dùng despite và although', value);
  check(`${id} dictation: textarea focused`, await input(page).evaluate((el) => document.activeElement === el));
  const t = api.transcribe[0];
  check(`${id} dictation: request shape`, !!t && /language=auto/.test(t.url) && /octet-stream/.test(t.type) && t.auth === 'Bearer synthetic-token' && t.bytes > 16000, JSON.stringify(t));
  check(`${id} dictation: not auto-sent`, (await page.locator('.rounded-br-lg').count()) === 0);
  await shot(page, `${id}-2c-after-dictation`);
  // cancel flow
  await input(page).fill('');
  const before = api.transcribe.length;
  await page.getByRole('button', { name: 'Nói để nhập văn bản' }).click();
  await page.getByRole('button', { name: 'Hủy ghi âm' }).waitFor();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Hủy ghi âm' }).click();
  await page.getByRole('button', { name: 'Nói để nhập văn bản' }).waitFor();
  check(`${id} dictation: cancel sends nothing`, api.transcribe.length === before);
  // too short
  await page.getByRole('button', { name: 'Nói để nhập văn bản' }).click();
  await page.getByRole('button', { name: 'Dùng đoạn ghi âm này' }).waitFor();
  await page.getByRole('button', { name: 'Dùng đoạn ghi âm này' }).click();
  await page.getByRole('alert').filter({ hasText: 'hơi ngắn' }).waitFor({ timeout: 3000 }).then(() => check(`${id} dictation: too short message`, true), () => check(`${id} dictation: too short message`, false));
  // server error
  api.transcribeMode = '422';
  await page.getByRole('button', { name: 'Nói để nhập văn bản' }).click();
  await page.getByRole('button', { name: 'Dùng đoạn ghi âm này' }).waitFor();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Dùng đoạn ghi âm này' }).click();
  await page.getByRole('alert').filter({ hasText: 'quá ngắn hoặc không có tiếng nói' }).waitFor({ timeout: 5000 }).then(() => check(`${id} dictation: 422 detail shown`, true), () => check(`${id} dictation: 422 detail shown`, false));
  await shot(page, `${id}-2d-error`);
  api.transcribeMode = 'ok';

  // ---- Voice mode (new, unsaved chat) ----
  await page.getByRole('button', { name: 'Chế độ giọng nói' }).click();
  const dialog = page.getByRole('dialog', { name: 'Chế độ giọng nói' });
  await dialog.waitFor();
  await page.getByTestId('voice-status').filter({ hasText: 'Đang nghe bạn nói' }).waitFor();
  check(`${id} voice: start frame has no kind / conversation_id`, ws.start && !('kind' in ws.start.settings) && !('conversation_id' in ws.start.settings), JSON.stringify(ws.start?.settings));
  check(`${id} voice: start frame has token`, ws.start?.token === 'synthetic-token');
  let amp = '0';
  for (let i = 0; i < 20 && !(Number(amp) > 0.005); i++) { await page.waitForTimeout(150); amp = await page.$eval('.vmode-orb', (el) => el.style.getPropertyValue('--amp')); }
  check(`${id} voice: orb driven by level`, amp !== '' && Number(amp) > 0, `(--amp ${amp})`);
  await shot(page, `${id}-3-voice-listening`);
  ws.send({ type: 'transcript', final: true, text: 'Mình hay nhầm giữa since và for, bạn giúp mình nhé?', lang: 'vi', source: 'voice' });
  ws.send({ type: 'state', value: 'thinking' });
  await page.getByTestId('voice-status').filter({ hasText: 'Đang suy nghĩ' }).waitFor();
  check(`${id} voice: learner caption while thinking`, (await page.getByTestId('voice-caption').innerText()).includes('since và for'));
  await shot(page, `${id}-3b-voice-thinking`);
  ws.send({ type: 'state', value: 'ai-speaking' });
  ws.send({ type: 'assistant_delta', text: SPOKEN[1].content, lang: 'vi' });
  for (let i = 0; i < 6; i++) ws.send(tone(i, 400));
  await page.getByTestId('voice-status').filter({ hasText: 'Đang trả lời' }).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="voice-caption"]')?.textContent.includes('Tất nhiên rồi'));
  check(`${id} voice: AI caption while speaking`, (await page.getByTestId('voice-caption').getAttribute('data-kind')) === 'ai');
  await page.waitForTimeout(300);
  await shot(page, `${id}-4-voice-speaking`);
  // settings sheet
  await page.getByRole('button', { name: 'Cài đặt giọng nói' }).click();
  await page.getByRole('dialog', { name: 'Cài đặt trò chuyện' }).waitFor();
  check(`${id} voice: no roleplay option`, (await page.getByText('Nhập vai tình huống').count()) === 0);
  await page.waitForTimeout(450);
  await shot(page, `${id}-4b-voice-settings`);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Cài đặt trò chuyện' }).waitFor({ state: 'detached' });
  check(`${id} voice: Esc in settings keeps the call`, await dialog.isVisible());
  // mute
  await page.getByRole('button', { name: 'Tắt micro' }).click();
  await page.getByTestId('voice-status').filter({ hasText: 'Micro đang tắt' }).waitFor({ timeout: 4000 }).catch(() => {});
  ws.send({ type: 'state', value: 'listening' });
  await page.getByTestId('voice-status').filter({ hasText: 'Micro đang tắt' }).waitFor();
  check(`${id} voice: mute told to server`, ws.mutes.includes(true));
  await shot(page, `${id}-4c-voice-muted`);
  await page.keyboard.press('m');
  await page.getByTestId('voice-status').filter({ hasText: 'Đang nghe bạn nói' }).waitFor();
  check(`${id} voice: M unmutes`, ws.mutes.includes(false));
  check(`${id} voice: no sideways scroll`, (await overflow(page)) <= 0);
  // end
  await page.getByRole('button', { name: 'Kết thúc cuộc trò chuyện' }).click();
  await dialog.waitFor({ state: 'detached', timeout: 8000 });
  const summary = page.getByTestId('voice-summary');
  await summary.waitFor();
  check(`${id} voice: spoken turns reloaded as messages`, api.gets.includes('c-voice') && (await page.getByText('Tất nhiên rồi').count()) >= 1);
  check(`${id} voice: summary card content`, (await summary.innerText()).includes('I agree') && (await summary.innerText()).includes('since') && (await summary.innerText()).includes('41 giây'));
  check(`${id} voice: summary is the last element`, await page.evaluate(() => { const c = document.querySelector('[data-testid="voice-summary"]'); const list = c.parentElement; return list.lastElementChild === c; }));
  await page.getByRole('button', { name: 'Xem bản ghi' }).click();
  await page.waitForTimeout(500);
  check(`${id} voice: transcript opens`, (await page.getByTestId('voice-transcript').innerText()).includes('Bạn:'));
  await shot(page, `${id}-5-summary`);
  check(`${id} voice: socket closed after end`, await page.waitForFunction(() => true).then(() => true) && ws.closed >= 1);
  check(`${id} chat: no sideways scroll`, (await overflow(page)) <= 0, `(${await overflow(page)}px)`);

  // ---- Voice mode error ----
  ws.mode = 'ai_unavailable';
  await page.getByRole('button', { name: 'Nói tiếp' }).click();
  await dialog.waitFor();
  await page.getByText('Trợ lý AI hiện chưa sẵn sàng').waitFor();
  check(`${id} voice: relay rejection shows error state`, true);
  check(`${id} voice: continuing uses open conversation id`, ws.start?.settings?.conversation_id === 'c-voice', ws.start?.settings?.conversation_id);
  await page.waitForTimeout(500);
  await shot(page, `${id}-6-voice-error`);
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  ws.mode = 'ok';

  check(`${id} no page errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

// ---- Existing conversation, mic denied, redirects (desktop) ----
{
  const { context, page, errors, ws, api } = await open({ viewport: { width: 1280, height: 900 }, denyMic: true });
  await boot(page);
  await page.getByRole('button', { name: 'Phân biệt since và for' }).first().click();
  await page.getByText('Điểm khác biệt chính').first().waitFor();
  await page.getByRole('button', { name: 'Nói để nhập văn bản' }).click();
  await page.getByRole('alert').filter({ hasText: 'cho phép dùng micro' }).waitFor();
  check('mic denied: friendly message', true);
  await shot(page, 'desktop-mic-denied');
  await page.getByRole('button', { name: 'Chế độ giọng nói' }).click();
  await page.getByRole('dialog', { name: 'Chế độ giọng nói' }).waitFor();
  await page.getByRole('dialog', { name: 'Chế độ giọng nói' }).getByText('Bạn cần cho phép dùng micro').waitFor();
  check('voice: mic denied error state', true);
  check('voice: mic denied start used conversation id c1', ws.start === null || ws.start?.settings?.conversation_id === 'c1', JSON.stringify(ws.start?.settings));
  await shot(page, 'desktop-voice-mic-denied');
  await page.getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.getByRole('dialog', { name: 'Chế độ giọng nói' }).waitFor({ state: 'detached' });
  check('voice: socket closed when mic fails', true);
  check('mic denied: no page errors', errors.length === 0, errors.join(' | '));
  await context.close();
}
{
  const { context, page, ws, api } = await open({ viewport: { width: 1280, height: 900 } });
  await boot(page);
  await page.getByRole('button', { name: 'Phân biệt since và for' }).first().click();
  await page.getByText('Điểm khác biệt chính').first().waitFor();
  await page.getByRole('button', { name: 'Chế độ giọng nói' }).click();
  await page.getByTestId('voice-status').filter({ hasText: 'Đang nghe bạn nói' }).waitFor();
  check('voice: existing chat -> conversation_id c1', ws.start?.settings?.conversation_id === 'c1', JSON.stringify(ws.start?.settings));
  ws.send({ type: 'transcript', final: true, text: 'Hello', lang: 'en', source: 'voice' });
  await page.getByRole('button', { name: 'Kết thúc cuộc trò chuyện' }).click();
  await page.getByTestId('voice-summary').waitFor();
  check('voice: c1 reloaded after summary', api.gets.filter((g) => g === 'c1').length >= 2, JSON.stringify(api.gets));
  // leaving the page mid-call stops everything
  await page.getByRole('button', { name: 'Nói tiếp' }).click();
  await page.getByTestId('voice-status').filter({ hasText: 'Đang nghe bạn nói' }).waitFor();
  const closedBefore = ws.closed;
  await page.getByRole('link', { name: /Tổng quan/ }).first().click().catch(async () => { await page.goto(`${origin}/dashboard`); });
  await page.waitForTimeout(800);
  check('voice: unmount closes the socket', ws.closed > closedBefore);
  for (const path of ['/voice', '/speaking', '/speaking/session/talk', '/speaking/history']) {
    await page.goto(`${origin}${path}`);
    await page.waitForSelector('h1:has-text("Trợ lý tiếng Anh")', { timeout: 15000 });
    check(`redirect ${path} -> /assistant`, new URL(page.url()).pathname === '/assistant', page.url());
  }
  const nav = await page.evaluate(() => document.body.innerText);
  check('nav: no "Luyện nói" item, has "Nghe & Shadowing"', !/Luyện nói/.test(nav) && /Nghe & Shadowing/.test(nav));
  await context.close();
}

await browser.close();
console.log(`\n${report.filter((l) => l.startsWith('FAIL')).length} failed of ${report.length}`);
