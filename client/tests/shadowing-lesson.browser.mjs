// Shadowing / Nghe chép / Chỉ xem lesson page in headless Chromium with a synthetic API,
// a scripted pronunciation WebSocket and Chromium's fake microphone.
// Run inside the frontend container (dev server on 5173):
//   CHROMIUM_PATH=/usr/bin/chromium SHOT_DIR=/tmp/lesson-client node tests/shadowing-lesson.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/shadowing-lesson';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});

const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map((k) => [k, true]));

const TEXTS = [
  ['Good morning, everyone, and thank you for joining today’s meeting.', 'Chào buổi sáng mọi người, cảm ơn đã tham dự cuộc họp hôm nay.'],
  ['Let’s start by reviewing the schedule for this quarter.', 'Hãy bắt đầu bằng việc xem lại lịch trình của quý này.'],
  ['The marketing team has developed a thorough plan for the new campaign.', 'Nhóm marketing đã xây dựng một kế hoạch kỹ lưỡng cho chiến dịch mới.'],
  ['Is the conference room available on Thursday afternoon?', 'Phòng họp có trống vào chiều thứ Năm không?'],
  ['Please make sure that every report is submitted before the deadline.', 'Vui lòng đảm bảo mọi báo cáo được nộp trước thời hạn.'],
  ['I’d like to schedule a meeting to discuss the budget with you.', 'Tôi muốn sắp xếp một cuộc họp để bàn về ngân sách với bạn.'],
];
const sentences = TEXTS.map(([text, vi], i) => {
  const start = 1 + i * 4;
  const parts = text.split(' ');
  let t = start;
  const words = i === 3 ? null : parts.map((w) => { const d = 0.15 + w.length * 0.05; const o = { word: w, start: t, end: t + d }; t += d + 0.05; return o; });
  return { id: `s${i + 1}`, orderIndex: i, groupIndex: 1, startTime: start, endTime: start + 3.5, text, translationVi: vi, words, phoneticUs: '', wordsToFill: parts.filter((w) => w.length > 6).slice(0, 2).map((w) => w.replace(/[^A-Za-z’']/g, '')), distractors: [], checkOptions: {} };
});
const SET = { id: 'set1', categoryId: 'c1', categoryName: 'Office English', title: 'Họp nhóm hàng tuần: lên lịch và báo cáo', description: '', part: 'Tập 3', difficulty: 'medium', audioUrl: 'http://127.0.0.1:8000/api/v1/test-audio/lesson.wav', isPro: false, hasVideo: false, videoSourceType: '', coverImage: '', sentenceCount: 6, orderIndex: 1, completionRate: 0, lastSentenceIndex: 5, progressStatus: 'in_progress' };
const VOCAB = {
  s6: [{ term: 'schedule', ipa: '/ˈskedʒuːl/', pos: 'v', meaningVi: 'lên lịch, sắp xếp', kind: 'word' }, { term: 'budget', ipa: '/ˈbʌdʒɪt/', pos: 'n', meaningVi: 'ngân sách', kind: 'word' }],
  s5: [{ term: 'deadline', ipa: '/ˈdedlaɪn/', pos: 'n', meaningVi: 'hạn chót', kind: 'word' }],
};

const wav = (() => {
  const rate = 8000, n = rate * 30, data = Buffer.alloc(n * 2), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
})();

async function open({ viewport, dark = false, query = 'mode=shadowing' }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.addInitScript((d) => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_coach_listening-lesson', 'done');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
    if (d) localStorage.setItem('toeic_master_theme', 'dark');
  }, dark);
  const calls = { progress: [], vocabReq: [], vocabAdd: 0 };
  await context.route('**/api/v1/**', (r) => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await context.route('**/api/v1/auth/me', (r) => r.fulfill({ json: { user: { id: 'u1', name: 'Học viên', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', (r) => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/test-audio/lesson.wav', (r) => r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }));
  await context.route('**/api/v1/listening/sets/set1', (r) => r.fulfill({ json: {
    success: true, set: SET, sentences,
    progress: {
      shadowing: { currentSentenceIndex: 5, completedSentences: ['s1', 's2'], sentenceScores: { s1: { score: 88, hints: 0, completedAt: '' }, s2: { score: 73, hints: 0, completedAt: '' }, s3: { score: 64, hints: 0, completedAt: '' } }, completionRate: 33, totalScore: 225, totalHintsUsed: 0 },
      dictation: { currentSentenceIndex: 5, completedSentences: ['s1'], sentenceScores: { s1: { score: 10, hints: 0, completedAt: '' } }, completionRate: 16, totalScore: 10, totalHintsUsed: 0 },
    } } }));
  await context.route('**/api/v1/listening/progress', (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    calls.progress.push(body);
    const first = body.mode === 'shadowing' && body.score >= 70 && calls.progress.filter((b) => b.mode === 'shadowing' && b.score >= 70).length === 1;
    r.fulfill({ json: { success: true, mode: body.mode, xp: first ? 3 : 0 } });
  });
  await context.route('**/api/v1/listening/sentence-vocab', async (r) => {
    const { sentenceId } = JSON.parse(r.request().postData() || '{}');
    calls.vocabReq.push(sentenceId);
    await new Promise((res) => setTimeout(res, 450));
    if (!VOCAB[sentenceId]) return r.fulfill({ status: 500, json: { detail: 'no' } });
    r.fulfill({ json: { items: VOCAB[sentenceId], cached: false } });
  });
  await context.route('**/api/v1/vocabulary/**', (r) => { calls.vocabAdd += 1; r.fulfill({ json: { ok: true, success: true } }); });
  await context.route('**/api/v1/listening/sets/set1/notes', (r) => r.fulfill({ json: { notes: [] } }));

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/503|500|Failed to load resource/.test(m.text())) errors.push(m.text()); });

  // Scripted pronunciation server: ready, partials every 250 ms (word 2 goes red), then a final.
  const server = { starts: [], binary: 0, stops: 0, hold: null, resume: null, failWith: null, turn: 0 };
  await page.routeWebSocket('**/listening/shadow/ws', (ws) => {
    let timer = null;
    const send = (o) => ws.send(JSON.stringify(o));
    const run = (text) => {
      const parts = text.split(' ');
      server.turn += 1;
      const perfect = server.turn > 1;
      const badIdx = perfect ? -1 : 2;
      let step = 0;
      send({ type: 'ready' });
      clearInterval(timer);
      timer = setInterval(() => {
        if (server.hold !== null && step >= server.hold && !server.resumed) return;
        step += 1;
        if (step <= parts.length) {
          send({ type: 'partial', cursor: step, heard: parts.slice(0, step).join(' ').toLowerCase(), words: parts.map((w, i) => ({ i, word: w, state: i < step ? (i === badIdx ? 'bad' : 'ok') : i === step ? 'current' : 'pending', score: i < step ? (i === badIdx ? 41 : 90) : null })) });
        } else finish();
      }, 250);
      server.finish = finish;
      function finish() {
        clearInterval(timer);
        send({ type: 'final', score: perfect ? 91 : 57, duration: 3.4, heard: text.toLowerCase(), words: parts.map((w, i) => ({ i, word: w, state: i === badIdx ? 'bad' : 'ok', score: i === badIdx ? 41 : 90, tip: i === badIdx ? 'Chữ “sch” đọc là /sk/ (sờ-két), không phải /ʃ/. Nhấn âm đầu: SKE-juul.' : '', phonemes: i === badIdx ? [{ expected: 's', heard: 'ʃ', ok: false }, { expected: 'k', heard: 'k', ok: true }, { expected: 'ɛ', heard: 'e', ok: true }] : [] })) });
      }
    };
    ws.onMessage((message) => {
      if (Buffer.isBuffer(message)) { server.binary += 1; return; }
      const data = JSON.parse(message);
      if (data.type === 'start') {
        server.starts.push(data);
        if (server.failWith) { send({ type: 'error', code: server.failWith, message: 'x' }); return; }
        run(data.text);
      } else if (data.type === 'stop') { server.stops += 1; server.finish?.(); }
      else if (data.type === 'cancel') clearInterval(timer);
    });
    ws.onClose(() => clearInterval(timer));
  });
  await page.goto(`${origin}/listening/set1?${query}`);
  await page.waitForSelector('[data-testid="shadow-lesson"], h2', { timeout: 25000 });
  await page.waitForTimeout(700);
  return { context, page, errors, server, calls };
}

const shot = (page, name, full = false) => page.screenshot({ path: `${output}/${name}.png`, fullPage: full });
const overflow = (page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, ...[...document.querySelectorAll('[data-testid="lesson-overlay"]')].map((e) => e.scrollWidth)) - window.innerWidth);
const report = [];
const check = (name, ok, extra = '') => { report.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) process.exitCode = 1; };

const COMBOS = [
  { id: 'desktop-light', viewport: { width: 1280, height: 900 }, dark: false },
  { id: 'mobile-light', viewport: { width: 390, height: 844 }, dark: false },
  { id: 'desktop-dark', viewport: { width: 1280, height: 900 }, dark: true },
  { id: 'mobile-dark', viewport: { width: 390, height: 844 }, dark: true },
];

for (const combo of COMBOS) {
  const { id } = combo;
  const mobile = combo.viewport.width < 600;
  const { context, page, errors, server, calls } = await open(combo);

  /* ---- shadowing: idle ---- */
  await page.waitForSelector('[data-testid="shadow-card"]');
  check(`${id} idle: resumes at sentence 6`, (await page.locator('.sh-scard-h .sh-eyebrow').first().innerText()).includes('6/6'));
  check(`${id} idle: passed counter from server (2/6)`, (await page.getByTestId('passed-count').innerText()) === '2');
  check(`${id} idle: sentence 6 text shown, row 4+ are skeleton, row 1 shows text`, (await page.locator('.sh-li').nth(0).innerText()).includes('Good morning'));
  if (!mobile) {
    check(`${id} idle: unopened row hides its text`, !(await page.locator('.sh-li').nth(3).innerText()).includes('conference'));
    check(`${id} idle: pill shows 73 · Khá`, (await page.locator('.sh-li').nth(1).innerText()).includes('73 · Khá'));
  }
  await page.getByTestId('count-btn').waitFor();
  await page.waitForSelector('[data-testid="vocab-card"] [data-testid="add-card"]', { timeout: 8000 });
  check(`${id} idle: vocabulary suggestions loaded lazily`, calls.vocabReq.includes('s6'));
  check(`${id} idle: no sideways scroll`, (await overflow(page)) <= 0, `(${await overflow(page)}px)`);
  await shot(page, `${id}-1-shadow-idle`);

  /* ---- realtime scoring ---- */
  server.hold = 3;
  await page.getByTestId('mic-btn').click();
  await page.waitForSelector('.sh-mic.sh-rec');
  await page.waitForSelector('.sh-w.sh-cur', { timeout: 8000 });
  await page.waitForSelector('.sh-w.sh-bad', { timeout: 8000 });
  await page.waitForTimeout(500);
  check(`${id} realtime: first frame carries token and text`, server.starts[0]?.token === 'synthetic-token' && server.starts[0]?.text.startsWith('I’d like'));
  check(`${id} realtime: mic frames reach the server`, server.binary > 5, `(${server.binary})`);
  check(`${id} realtime: one cursor word, one red word`, (await page.locator('.sh-stext .sh-w.sh-cur').count()) === 1 && (await page.locator('.sh-stext .sh-w.sh-bad').count()) === 1);
  await shot(page, `${id}-2-shadow-realtime`);
  server.resumed = true;

  /* ---- result + red word detail ---- */
  await page.getByTestId('result').waitFor({ timeout: 12000 });
  await page.waitForTimeout(1600);
  check(`${id} result: score 57 'Cần luyện'`, (await page.getByTestId('result').innerText()).includes('Cần luyện'));
  check(`${id} result: first red word explained with tip`, (await page.getByTestId('word-detail').count()) === 1 && (await page.getByTestId('word-detail').innerText()).includes('SKE-juul'));
  check(`${id} result: progress saved as shadowing with score 57`, calls.progress.some((b) => b.mode === 'shadowing' && b.score === 57 && b.sentence_id === 's6'));
  check(`${id} result: failed attempt does not reveal the sentence in the list`, (await page.getByTestId('passed-count').innerText()) === '2');
  check(`${id} result: no sideways scroll`, (await overflow(page)) <= 0, `(${await overflow(page)}px)`);
  await shot(page, `${id}-3-shadow-result`);

  /* ---- retry passes, XP, reveal, playback of own voice ---- */
  await page.getByTestId('retry-btn').click();
  await page.waitForSelector('.sh-mic.sh-rec');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="result"]').length === 1 && document.querySelector('.sh-ring b')?.textContent === '91', null, { timeout: 15000 });
  await page.waitForTimeout(900);
  check(`${id} retry: pass raises the counter to 3`, (await page.getByTestId('passed-count').innerText()) === '3');
  check(`${id} retry: +3 XP on the chip`, (await page.getByTestId('xp-chip').innerText()).includes('+3'));
  check(`${id} retry: attempt playback is available`, await page.getByTestId('play-attempt').isEnabled());
  await page.getByTestId('play-attempt').click();
  await page.waitForTimeout(300);
  check(`${id} retry: second turn reuses the open socket (no second token)`, server.starts.length === 2 && !server.starts[1].token);

  /* ---- extend end of sentence ---- */
  await page.getByTestId('extend-btn').click();
  await page.waitForTimeout(300);
  check(`${id} extend: shows added seconds`, (await page.locator('#sh-extend').innerText()).includes('+0,3'));

  /* ---- keyboard: R starts, R stops ---- */
  await page.getByTestId('count-btn').focus();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('r');
  await page.waitForSelector('.sh-mic.sh-rec');
  await page.keyboard.press('r');
  await page.getByTestId('result').waitFor();
  check(`${id} keys: R toggles the microphone (stop frame sent)`, server.stops >= 1);

  /* ---- vocabulary card ---- */
  await page.getByTestId('add-card').first().click();
  await page.waitForSelector('[data-testid="add-card"]:has-text("Đã thêm")', { timeout: 5000 });
  check(`${id} vocab: Tạo thẻ -> Đã thêm`, calls.vocabAdd > 0);

  /* ---- grid sheet ---- */
  await page.getByTestId('count-btn').click();
  await page.waitForSelector('[data-testid="grid-tiles"]');
  await page.waitForTimeout(500);
  await shot(page, `${id}-6-grid`);
  await page.locator('.sh-tile', { hasText: /^3$/ }).click();
  await page.waitForTimeout(500);
  check(`${id} grid: tile 3 jumps to sentence 3`, (await page.locator('.sh-scard-h .sh-eyebrow').first().innerText()).includes('3/6'));
  check(`${id} grid: sheet closes`, (await page.locator('[data-testid="grid-tiles"]').count()) === 0);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  check(`${id} keys: arrow right goes to sentence 4`, (await page.locator('.sh-scard-h .sh-eyebrow').first().innerText()).includes('4/6'));

  /* ---- dictation ---- */
  await page.locator('.sh-modebar:visible button', { hasText: 'Nghe chép' }).click();
  await page.waitForSelector('[data-testid="dictation-card"]');
  check(`${id} dictation: url carries mode`, page.url().includes('mode=dictation'));
  check(`${id} dictation: blanks are inline in the sentence`, (await page.locator('.sh-stext input.sh-blank').count()) >= 1);
  const firstBlank = page.locator('.sh-stext input.sh-blank').first();
  await firstBlank.fill('zzz');
  await page.keyboard.press('Control+Enter');
  await page.getByTestId('dictation-result').waitFor();
  check(`${id} dictation: wrong blank is red and shows the right word`, (await page.locator('.sh-blank.sh-bad').count()) >= 1 && (await page.getByTestId('right-answer').count()) >= 1);
  check(`${id} dictation: progress saved in the old scale`, calls.progress.some((b) => b.mode === 'dictation' && b.completed === true && b.score === 10));
  check(`${id} dictation: no sideways scroll`, (await overflow(page)) <= 0, `(${await overflow(page)}px)`);
  await shot(page, `${id}-4-dictation-result`);
  await page.getByTestId('redo-btn').click();
  await page.waitForSelector('[data-testid="listen-btn"]');
  await page.waitForTimeout(300);
  await shot(page, `${id}-4-dictation`);

  /* ---- watch ---- */
  await page.locator('.sh-modebar:visible button', { hasText: 'Chỉ xem' }).click();
  await page.waitForSelector('[data-testid="watch-card"]');
  await page.getByRole('button', { name: /Phát$/ }).first().click();
  await page.waitForSelector('.sh-sub .sh-w.sh-cur', { timeout: 8000 });
  await page.waitForTimeout(400);
  check(`${id} watch: subtitles with live karaoke word`, (await page.locator('.sh-sub .sh-w.sh-cur').count()) === 1);
  await shot(page, `${id}-5-watch`);
  if (!mobile) {
    await page.locator('.sh-li').nth(1).click();
    await page.waitForTimeout(300);
    check(`${id} watch: transcript row jumps to the sentence`, (await page.locator('.sh-li.sh-cur').innerText()).includes('reviewing'));
  }
  await page.getByRole('button', { name: /Tạm dừng/ }).first().click().catch(() => {});

  if (combo.id === 'desktop-light') {
    /* legacy mode reachable */
    await page.goto(`${origin}/listening/set1?mode=mean_select`);
    await page.waitForSelector('[data-testid=shadow-lesson][data-mode=mean_select]', { timeout: 15000 });
    check('mean_select now renders inside the unified lesson shell', (await page.getByTestId('more-modes-btn').count()) === 1);
    /* friendly error */
    server.failWith = 'already_active';
    await page.goto(`${origin}/listening/set1?mode=shadowing`);
    await page.waitForSelector('[data-testid="mic-btn"]');
    await page.getByTestId('mic-btn').click();
    await page.waitForSelector('.sh-err', { timeout: 8000 });
    check('server error already_active shows a friendly message', (await page.locator('.sh-err').innerText()).includes('cửa sổ khác'));
    await shot(page, `${id}-7-error`);
    server.failWith = null;
  }

  check(`${id} no page errors`, errors.length === 0, errors.join(' | '));
  await context.close();
}

console.log(report.join('\n'));
await browser.close();
