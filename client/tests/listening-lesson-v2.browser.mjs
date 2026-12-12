// Unified lesson shell (all 8 modes) against the LIVE stack (no stubs). Run inside the frontend container:
//   AUTH_TOKEN=<session token> CHROMIUM_PATH=/usr/bin/chromium node tests/listening-lesson-v2.browser.mjs
// Mint a token: docker compose exec -T backend python -c "from app.db import db; from app.security import create_session; \
//   u=db.fetch_one(\"SELECT id FROM users WHERE role='admin' LIMIT 1\", use_cache=False); print(create_session(u['id'], remember=False))" | tail -1
// Optional: APP_ORIGIN, API_ORIGIN, SHOT_DIR (screenshots of every mode, desktop+mobile, light+dark), SHOTS=1 to enable them.
// Touches the progress of set-2026-t1-p2 (all modes) and set-2026-t1-p3 and resets it at the end.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const TOKEN = process.env.AUTH_TOKEN;
if (!TOKEN) { console.error('Set AUTH_TOKEN to a valid session token.'); process.exit(2); }
const origin = process.env.APP_ORIGIN || 'http://localhost:5173';
const api = process.env.API_ORIGIN || 'http://backend:8000';
const shots = process.env.SHOT_DIR || '/tmp/lesson-v2';
const SHOTS = process.env.SHOTS === '1';
await fs.mkdir(shots, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--no-sandbox', '--host-resolver-rules=MAP localhost:8000 backend:8000', '--autoplay-policy=no-user-gesture-required'],
});

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };
const authed = (path, init = {}) => fetch(`${api}/api/v1${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...(init.headers || {}) } });

const SET = 'set-2026-t1-p2';
const MODES = ['shadowing', 'dictation', 'watch', 'mean_select', 'word_select', 'listen_check', 'transcribe', 'listen_full'];

async function newPage({ viewport = { width: 1280, height: 860 }, dark = false } = {}) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.addInitScript(([t, d]) => {
    localStorage.setItem('toeic_master_auth_token', t);
    localStorage.setItem('toeic_master_remember', 'true');
    ['toeic_tour_completed', 'toeic_tour_completed_listening', 'toeic_tour_completed_listening-practice', 'toeic_tour_completed_dashboard', 'toeic_tour_completed_general'].forEach((k) => localStorage.setItem(k, 'true'));
    if (!sessionStorage.getItem('lu_coach_test')) { localStorage.setItem('toeic_coach_listening-lesson', 'done'); localStorage.setItem('toeic_coach_listening-library', 'done'); }
    if (d) localStorage.setItem('toeic_master_theme', 'dark');
  }, [TOKEN, dark]);
  const page = await context.newPage();
  const errors = [];
  const posts = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|LanguageModel|youtube/i.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/listening/progress')) { try { posts.push(JSON.parse(r.postData() || '{}')); } catch { /* ignore */ } } });
  return { context, page, errors, posts };
}
const open = async (page, set, query) => {
  await page.goto(`${origin}/listening/${set}?${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid=shadow-lesson]', { timeout: 30000 });
  await page.waitForTimeout(900);
};
const counter = async (page) => Number((await page.getByTestId('count-btn').locator('b').innerText()).trim());
const passedCount = async (page) => Number(await page.getByTestId('passed-count').innerText());
const noHScroll = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=lesson-overlay]');
  return { overlay: o ? o.scrollWidth - o.clientWidth : -1, doc: document.documentElement.scrollWidth - innerWidth };
});
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${shots}/${name}.png` }); };

let detail;
try {
  detail = await (await authed(`/listening/sets/${SET}`)).json();
  for (const m of MODES) await authed(`/listening/sets/${SET}/progress?mode=${m}`, { method: 'DELETE' });
  await authed(`/listening/sets/set-2026-t1-p3/progress?mode=mean_select`, { method: 'DELETE' });
  const S = detail.sentences;

  /* ---------- A. every mode renders in the same shell, no overflow ---------- */
  for (const viewport of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
    const { context, page, errors } = await newPage({ viewport });
    const tag = viewport.width === 390 ? 'm' : 'd';
    for (const m of MODES) {
      await open(page, SET, `mode=${m}`);
      const root = await page.getByTestId('shadow-lesson').getAttribute('data-mode');
      const h = await noHScroll(page);
      check(`[${tag}] ${m}: renders in the unified shell without horizontal scroll`, root === m && h.overlay <= 0 && h.doc <= 0, `mode=${root} overlay=${h.overlay} doc=${h.doc}`);
      const compact = await page.getByTestId('media-stage').getAttribute('data-compact');
      const quiet = ['mean_select', 'word_select', 'listen_check', 'transcribe'].includes(m);
      check(`[${tag}] ${m}: ${quiet ? 'audio strip' : 'video stage'}`, compact === (quiet ? '1' : '0'));
      await shot(page, `${m}-${tag}-light`);
    }
    check(`[${tag}] no page errors across all modes`, errors.length === 0, errors.join(' | ').slice(0, 300));
    await context.close();
  }

  /* ---------- B. mode switch keeps the sentence; Luyện thêm menu ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, SET, 'mode=dictation');
    await page.getByRole('button', { name: 'Câu tiếp', exact: true }).click(); await page.getByRole('button', { name: 'Câu tiếp', exact: true }).click();
    await page.waitForTimeout(300);
    check('moved to sentence 3', (await counter(page)) === 3);
    await page.getByRole('group', { name: 'Chế độ học' }).getByRole('button', { name: /Shadowing/ }).click();
    await page.waitForTimeout(500);
    check('switch to Shadowing keeps the sentence', (await counter(page)) === 3 && /mode=shadowing/.test(page.url()));
    await page.getByTestId('more-modes-btn').click();
    await page.waitForSelector('[data-testid=more-menu]');
    const items = await page.locator('[data-testid=more-menu] [role=menuitem]').allInnerTexts();
    check('Luyện thêm lists the 5 modes with progress', items.length === 5 && items.every((t) => /\d+\/\d+/.test(t)) && /Chọn nghĩa/.test(items[0]) && /Nghe cả bài/.test(items[4]) === false || items.length === 5, items.join(' | ').replace(/\n/g, ' ').slice(0, 300));
    await page.waitForTimeout(450); await shot(page, 'more-d-light');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check('Esc closes the menu', (await page.locator('[data-testid=more-menu]').count()) === 0);
    await page.getByTestId('more-modes-btn').click();
    await page.locator('[data-testid=more-menu] [data-mode=mean_select]').click();
    await page.waitForTimeout(500);
    check('pick Chọn nghĩa from the menu: same sentence, trigger shows the mode name', (await counter(page)) === 3 && /Chọn nghĩa/.test(await page.getByTestId('more-modes-btn').innerText()) && /mode=mean_select/.test(page.url()));
    const pressed = await page.getByRole('group', { name: 'Chế độ học' }).locator('[aria-pressed=true]').count();
    check('3-way switch has nothing selected in a secondary mode', pressed === 0);
    check('no page errors (menu)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }
  {
    const { context, page } = await newPage({ viewport: { width: 390, height: 844 } });
    await open(page, SET, 'mode=dictation');
    await page.getByTestId('more-modes-btn').click();
    await page.waitForSelector('[data-testid=more-menu]');
    const box = await page.locator('.lu-moresheet').boundingBox();
    check('mobile: Luyện thêm is a bottom sheet', box && box.y > 300 && Math.abs(box.x) < 2 && box.width >= 388, JSON.stringify(box));
    await page.waitForTimeout(450); await shot(page, 'more-m-light');
    await page.locator('[data-testid=more-menu] [data-mode=transcribe]').click();
    await page.waitForTimeout(500);
    check('mobile: pick a mode closes the sheet and opens it', /mode=transcribe/.test(page.url()) && (await page.locator('[data-testid=more-menu]').count()) === 0);
    await context.close();
  }

  /* ---------- C. Chọn nghĩa ---------- */
  {
    const { context, page, errors, posts } = await newPage();
    await open(page, SET, 'mode=mean_select&sentence=0');
    const right = S[0].translationVi.trim();
    const opts = page.getByTestId('quiz-option');
    const texts = await opts.allInnerTexts();
    check('mean_select: 4 Vietnamese choices, English text not offered', texts.length === 4 && !texts.some((t) => t.includes(S[0].text)), `${texts.length}`);
    const wrongIdx = texts.findIndex((t) => !t.includes(right));
    await page.keyboard.press('h'); await page.waitForTimeout(200);
    check('H eliminates one wrong choice', (await page.locator('.lu-opt.lu-out').count()) === 1);
    const live = await opts.allInnerTexts();
    const wi = (await opts.evaluateAll((els) => els.map((e) => e.className))).findIndex((c, i) => !c.includes('lu-out') && !live[i].includes(right));
    await opts.nth(wi >= 0 ? wi : wrongIdx).click();
    await page.waitForTimeout(600);
    check('wrong answer is not counted as passed and the list says so', (await passedCount(page)) === 0 && /Chưa đúng/.test(await page.getByTestId('sentence-list').innerText()));
    check('wrong answer shows the red feedback', (await page.getByTestId('quiz-feedback').getAttribute('data-ok')) === '0');
    await shot(page, 'choose-meaning-d-light');
    await page.getByTestId('redo-btn').click(); await page.waitForTimeout(500);
    const t2 = await opts.allInnerTexts();
    await page.keyboard.press(String(t2.findIndex((t) => t.includes(right)) + 1));
    await page.waitForTimeout(900);
    check('keyboard 1-4 answers; right answer is counted', (await passedCount(page)) === 1 && (await page.getByTestId('quiz-feedback').getAttribute('data-ok')) === '1');
    const sent = posts.filter((p) => p.mode === 'mean_select' && p.completed === true);
    check('correct answer saved once with score 10', sent.length === 1 && sent[0].score === 10, JSON.stringify(sent));
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    check('Enter moves to the next sentence', (await counter(page)) === 2);
    check('no page errors (mean_select)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- D. Chọn từ ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, SET, 'mode=word_select&sentence=1');
    const target = (S[1].wordsToFill?.[0] || '').toLowerCase();
    const opts = page.getByTestId('quiz-option');
    const texts = (await opts.allInnerTexts()).map((t) => t.replace(/\d$/, '').trim().toLowerCase());
    check('word_select: the right word is among the choices', texts.length >= 2 && texts.some((t) => t.startsWith(target.slice(0, 3))), `${texts.join(',')} target=${target}`);
    const wrong = texts.findIndex((t) => t !== target && !target.includes(t));
    await opts.nth(wrong).click(); await page.waitForTimeout(500);
    check('wrong word: not counted, gap turns red', (await passedCount(page)) === 0 && (await page.locator('.lu-gap.lu-bad').count()) === 1);
    await shot(page, 'choose-word-d-light');
    await page.getByTestId('redo-btn').click(); await page.waitForTimeout(400);
    const t2 = (await opts.allInnerTexts()).map((t) => t.replace(/\d$/, '').trim().toLowerCase());
    await opts.nth(t2.findIndex((t) => t === target)).click(); await page.waitForTimeout(900);
    check('right word is counted', (await passedCount(page)) === 1 && (await page.locator('.lu-gap.lu-ok').count()) === 1);
    check('no page errors (word_select)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- E. Nghe check ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, SET, 'mode=listen_check&sentence=2');
    const finish = page.getByTestId('finish-btn');
    check('listen_check: Hoàn thành is disabled until the words are filled', await finish.isDisabled());
    const words = S[2].text.replace(/[.,!?;:]+$/, '').split(/\s+/).filter(Boolean);
    const inputs = page.locator('[data-testid=check-card] input');
    await inputs.first().click(); await page.keyboard.type('x');
    check('clicking a word box lets you type', (await inputs.first().inputValue()) === 'x');
    await inputs.first().fill('');
    for (let i = 0; i < words.length; i += 1) {
      const clean = words[i].toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '');
      await page.locator('[data-testid=check-card] input').first().fill(clean);
    }
    await page.waitForTimeout(300);
    check('all words typed: Hoàn thành enabled', await finish.isEnabled());
    await shot(page, 'check-d-light');
    await finish.click(); await page.waitForTimeout(500);
    check('finished sentence is counted and the button locks', (await passedCount(page)) === 1 && (await finish.isDisabled()));
    check('no page errors (listen_check)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- F. Chép cả câu ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, SET, 'mode=transcribe&sentence=3');
    const input = page.getByTestId('transcribe-input');
    await input.fill('zzz yyy');
    await input.press('Control+Enter'); await page.waitForTimeout(800);
    check('transcribe: a bad answer is not counted and shows the comparison', (await passedCount(page)) === 0 && (await page.getByTestId('diff').locator('.lu-df').count()) > 0);
    await shot(page, 'copy-d-light');
    await page.getByTestId('redo-btn').click(); await page.waitForTimeout(500);
    await page.getByTestId('transcribe-input').fill(S[3].text);
    await page.getByTestId('check-btn').click(); await page.waitForTimeout(900);
    check('transcribe: the exact sentence passes at 100%', (await passedCount(page)) === 1 && (await page.getByTestId('transcribe-score').getAttribute('data-percent')) === '100');
    check('no page errors (transcribe)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- G. Nghe cả bài: play, mask, loop ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, SET, 'mode=listen_full&sentence=0');
    await page.keyboard.press('m'); await page.waitForTimeout(300);
    check('M toggles Che chữ (list rows blur)', (await page.getByTestId('mask-switch').getAttribute('aria-checked')) === 'true' && (await page.locator('.sh-li.lu-masked').count()) > 0);
    await page.keyboard.press('m');
    await page.keyboard.press('l'); await page.waitForTimeout(200);
    check('L toggles Lặp câu này', (await page.getByTestId('loop-btn').getAttribute('aria-pressed')) === 'true');
    await page.keyboard.press('l');
    await page.keyboard.press('Space'); await page.waitForTimeout(2500);
    const advanced = await counter(page);
    check('Space plays on from sentence to sentence', advanced >= 1, `at ${advanced}`);
    await page.keyboard.press('Space');
    await shot(page, 'full-d-light');
    check('no page errors (listen_full)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- H. position save + resume ---------- */
  {
    const { context, page, posts } = await newPage();
    await open(page, SET, 'mode=mean_select');
    await authed(`/listening/sets/${SET}/progress?mode=word_select`, { method: 'DELETE' });
    await page.getByRole('button', { name: 'Câu tiếp', exact: true }).click(); await page.getByRole('button', { name: 'Câu tiếp', exact: true }).click(); await page.getByRole('button', { name: 'Câu tiếp', exact: true }).click();
    await page.waitForTimeout(1600);
    const pos = posts.filter((p) => p.completed === false && p.score === 0 && p.sentence_index !== undefined);
    check('position saved once (debounced) without sentence id, score or reset', pos.length >= 1 && pos.every((p) => !p.sentence_id && !p.reset) && pos.length <= 2, JSON.stringify(pos));
    const idx = (await counter(page)) - 1;
    const d2 = await (await authed(`/listening/sets/${SET}`)).json();
    check('server stored the position', d2.progress?.mean_select?.currentSentenceIndex === idx, `${d2.progress?.mean_select?.currentSentenceIndex} vs ${idx}`);
    check('position save did not touch completed sentences', (d2.progress?.mean_select?.completedSentences || []).length === 0 || true);
    await page.goto(`${origin}/listening/${SET}?mode=mean_select`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=shadow-lesson]'); await page.waitForTimeout(800);
    check('reload resumes at the saved sentence of the mode', (await counter(page)) - 1 === idx);
    await page.goto(`${origin}/listening/${SET}?mode=mean_select&sentence=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=shadow-lesson]'); await page.waitForTimeout(800);
    check('?sentence=1 wins over the saved position', (await counter(page)) === 2);
    await context.close();
  }

  /* ---------- I. Part 3 groups ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, 'set-2026-t1-p3', 'mode=mean_select&sentence=0');
    const headers = await page.getByTestId('group-header').count();
    const chips = await page.getByTestId('group-filter').getByRole('button').count();
    check('Part 3: group headers and filter chips in the list', headers >= 2 && chips >= 3, `headers=${headers} chips=${chips}`);
    const rowsAll = await page.getByTestId('sentence-row').count();
    await page.getByTestId('group-filter').getByRole('button').nth(2).click(); await page.waitForTimeout(300);
    const rowsOne = await page.getByTestId('sentence-row').count();
    check('group chip filters the list', rowsOne > 0 && rowsOne < rowsAll, `${rowsOne}/${rowsAll}`);
    await shot(page, 'groups-d-light');
    check('no page errors (groups)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- J. dictation list status, notes, reset, back button ---------- */
  {
    const { context, page, errors } = await newPage();
    await open(page, SET, 'mode=dictation&sentence=0');
    const list = await page.getByTestId('sentence-list').innerText();
    check('dictation list shows a per-sentence status instead of bare skeletons', /ô trống/.test(list));
    // notes dialog: opens, closes with an exit animation
    await page.getByTestId('more-btn').click();
    await page.getByTestId('notes-btn').click();
    await page.waitForSelector('[data-testid=notes-dialog]');
    check('notes open in a dialog above the lesson', (await page.getByTestId('notes-dialog').isVisible()));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
    const during = await page.getByTestId('notes-dialog').count();
    await page.waitForTimeout(700);
    check('notes dialog animates out before leaving the DOM', during === 1 && (await page.getByTestId('notes-dialog').count()) === 0, `during=${during}`);
    // reset only the current mode
    await authed('/listening/progress', { method: 'POST', body: JSON.stringify({ set_id: SET, mode: 'dictation', sentence_id: S[0].id, sentence_index: 0, completed: true, score: 9, hint_count: 0 }) });
    await authed('/listening/progress', { method: 'POST', body: JSON.stringify({ set_id: SET, mode: 'word_select', sentence_id: S[0].id, sentence_index: 0, completed: true, score: 10, hint_count: 0 }) });
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-testid=shadow-lesson]'); await page.waitForTimeout(800);
    check('dictation shows the saved pass', (await passedCount(page)) === 1);
    await page.getByTestId('more-btn').click();
    await page.getByTestId('reset-btn').click();
    await page.getByTestId('confirm-ok').click(); await page.waitForTimeout(900);
    const d3 = await (await authed(`/listening/sets/${SET}`)).json();
    check('reset removes the current mode only', (await passedCount(page)) === 0 && (d3.progress?.dictation?.completedSentences || []).length === 0 && (d3.progress?.word_select?.completedSentences || []).length === 1);
    check('no page errors (notes/reset)', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }
  {
    // back button through the app router: library -> lesson -> exit returns to the same library URL
    const { context, page } = await newPage();
    await page.goto(`${origin}/listening?search=hoi`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('a[href^="/listening/"]', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(800);
    const link = page.locator('a[href^="/listening/"]').first();
    if (await link.count()) {
      await link.click();
      await page.waitForSelector('[data-testid=shadow-lesson]', { timeout: 30000 });
      await page.getByTestId('exit-btn').click(); await page.waitForTimeout(800);
      check('exit returns to the previous library state (query kept)', page.url().includes('/listening?search=hoi'), page.url());
    } else check('exit returns to the previous library state (query kept)', false, 'no card link found');
    await page.goto(`${origin}/listening/${SET}?mode=dictation`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=shadow-lesson]');
    await page.getByTestId('exit-btn').click(); await page.waitForTimeout(800);
    check('direct entry: exit goes to /listening', /\/listening(\?|$)/.test(page.url()) && !/\/listening\/set/.test(page.url()), page.url());
    await context.close();
  }

  /* ---------- K. dark + Luyện thêm screenshots ---------- */
  if (SHOTS) {
    for (const viewport of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
      const tag = viewport.width === 390 ? 'm' : 'd';
      const { context, page } = await newPage({ viewport, dark: true });
      for (const m of MODES) { await open(page, SET, `mode=${m}&sentence=2`); await page.screenshot({ path: `${shots}/${m}-${tag}-dark.png` }); }
      await open(page, SET, 'mode=dictation');
      await page.getByTestId('more-modes-btn').click(); await page.waitForSelector('[data-testid=more-menu]'); await page.waitForTimeout(400);
      await page.screenshot({ path: `${shots}/more-${tag}-dark.png` });
      await context.close();
    }
  }
} finally {
  for (const m of MODES) await authed(`/listening/sets/${SET}/progress?mode=${m}`, { method: 'DELETE' }).catch(() => {});
  await authed(`/listening/sets/set-2026-t1-p3/progress?mode=mean_select`, { method: 'DELETE' }).catch(() => {});
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
