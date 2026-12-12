// Listening QA regressions against the LIVE stack (no stubs). Run inside the frontend container:
//   AUTH_TOKEN=<session token> node tests/listening-qa.browser.mjs
// Mint a token: docker compose exec -T backend python -c "from app.db import db; from app.security import create_session; \
//   u=db.fetch_one(\"SELECT id FROM users WHERE role='admin' LIMIT 1\", use_cache=False); print(create_session(u['id'], remember=False))" | tail -1
// Optional: APP_ORIGIN, API_ORIGIN, CHROMIUM_PATH, SHOT_DIR. Touches progress of set-2026-t1-p2 (dictation) and resets it at the end.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');

const TOKEN = process.env.AUTH_TOKEN;
if (!TOKEN) { console.error('Set AUTH_TOKEN to a valid session token.'); process.exit(2); }
const origin = process.env.APP_ORIGIN || 'http://localhost:5173';
const api = process.env.API_ORIGIN || 'http://backend:8000';
const shots = process.env.SHOT_DIR || '/tmp/listening-qa';
await fs.mkdir(shots, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--no-sandbox', '--host-resolver-rules=MAP localhost:8000 backend:8000', '--autoplay-policy=no-user-gesture-required'],
});

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`); };

async function newPage({ tour = false, viewport = { width: 1280, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(([t, withTour]) => {
    localStorage.setItem('toeic_master_auth_token', t);
    localStorage.setItem('toeic_master_remember', 'true');
    localStorage.setItem('toeic_coach_listening-lesson', 'done'); localStorage.setItem('toeic_coach_listening-library', 'done');
    if (!withTour) ['toeic_tour_completed', 'toeic_tour_completed_listening', 'toeic_tour_completed_listening-practice', 'toeic_tour_completed_dashboard', 'toeic_tour_completed_general'].forEach((k) => localStorage.setItem(k, 'true'));
  }, [TOKEN, tour]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|LanguageModel/.test(m.text())) errors.push(m.text()); });
  return { context, page, errors };
}
const authed = (path, init = {}) => fetch(`${api}/api/v1${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...(init.headers || {}) } });

try {
  /* ---------- A. library ---------- */
  if (!process.env.SKIP_LIBRARY) {
    const { context, page, errors } = await newPage();
    await page.goto(`${origin}/listening`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#tour-ls-grid', { timeout: 30000 });
    await page.waitForTimeout(800);
    const total = Number((await page.locator('small.tabular-nums').first().textContent()).replace(/\D/g, ''));
    const cards = () => page.locator('#tour-ls-grid > article').count();
    const header = async () => Number((await page.locator('small.tabular-nums').first().textContent()).replace(/\D/g, ''));
    const apiTotal = (await (await authed('/listening/sets?page=1&page_size=12')).json()).total;
    check('library header total equals API total', total === apiTotal, `${total} vs ${apiTotal}`);

    const level = (name) => page.getByRole('group', { name: 'Độ khó' }).getByRole('button', { name, exact: true });
    await level('Vừa').click(); await page.waitForTimeout(250);
    const medium = await header();
    await level('Khó').click(); await page.waitForTimeout(250);
    const hard = await header();
    await level('Mọi mức').click(); await page.waitForTimeout(250);
    check('level filter changes the list and card count follows the header', medium < total && hard < total && (await cards()) === Math.min(12, await header()), `medium=${medium} hard=${hard} all=${total}`);

    const catRow = page.getByRole('group', { name: 'Chủ đề' });
    check('only one "Tất cả" topic chip', (await catRow.getByRole('button', { name: 'Tất cả', exact: true }).count()) === 1);

    await page.getByLabel('Tìm bài học').fill('hoi dap'); await page.waitForTimeout(300);
    check('search without accents or "&" finds "Hỏi & Đáp" lessons', (await header()) > 0, `found ${await header()}`);
    await page.getByLabel('Tìm bài học').fill('');

    const mix = await page.locator('section[aria-labelledby=lib-mix] li').count();
    check('random set shows 4 lessons', mix === 4, `shown ${mix}`);

    const tests = await (await authed('/listening/tests-summary')).json();
    check('tests-summary has no "Test 0" entry', tests.tests.every((t) => t.testNumber >= 1), JSON.stringify(tests.tests.map((t) => t.testNumber)));
    check('no page errors on library', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
  }

  /* ---------- B. dictation correctness ---------- */
  {
    const set = 'set-2026-t1-p2';
    await authed(`/listening/sets/${set}/progress?mode=dictation`, { method: 'DELETE' });
    const { context, page, errors } = await newPage();
    await page.goto(`${origin}/listening/${set}?mode=dictation`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=dictation-card]', { timeout: 30000 });
    await page.waitForTimeout(1200);
    const detail = await (await authed(`/listening/sets/${set}`)).json();
    const first = detail.sentences[0];
    const answer = first.wordsToFill[0];

    const listText = await page.getByTestId('sentence-list').innerText();
    check('dictation list does not reveal unfinished answers', !listText.toLowerCase().includes(answer.toLowerCase()), `answer "${answer}"`);

    await page.getByTestId('check-btn').click();
    await page.waitForTimeout(500);
    check('blank submit is not counted as passed', (await page.getByTestId('passed-count').innerText()) === '0');
    await page.getByTestId('redo-btn').click();
    await page.waitForTimeout(300);

    await page.locator('[data-testid=dictation-card] input').first().fill(answer);
    await page.waitForTimeout(900);
    check('correct answer is counted', (await page.getByTestId('passed-count').innerText()) === '1');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=dictation-card]');
    await page.waitForTimeout(1000);
    check('progress survives a reload', (await page.getByTestId('passed-count').innerText()) === '1');

    // Same sentence again: the stored total must not grow.
    const post = () => authed('/listening/progress', { method: 'POST', body: JSON.stringify({ set_id: set, mode: 'dictation', sentence_id: first.id, sentence_index: 0, completed: true, score: 9, hint_count: 1 }) }).then((r) => r.json());
    const a = await post(); const b = await post();
    check('re-sending a finished sentence does not add up the score', a.totalScore === b.totalScore && a.totalHintsUsed === b.totalHintsUsed, `${a.totalScore} then ${b.totalScore}`);
    check('no page errors in dictation', errors.length === 0, errors.join(' | ').slice(0, 200));
    await context.close();
    await authed(`/listening/sets/${set}/progress?mode=dictation`, { method: 'DELETE' });
  }

  /* ---------- C. Part 1 photo + zoom ---------- */
  {
    const { context, page } = await newPage();
    await page.goto(`${origin}/listening/set-2026-t1-p1?mode=watch`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=media-stage]', { timeout: 30000 });
    await page.waitForTimeout(1500);
    check('Part 1 lesson shows the photo', (await page.locator('img.sh-vimg').count()) === 1);
    await page.getByTestId('zoom-btn').click();
    await page.waitForTimeout(500);
    check('photo zooms in a dialog and closes with Escape', (await page.locator('img.sh-zoomimg').count()) === 1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    check('zoom dialog closed', (await page.locator('img.sh-zoomimg').count()) === 0);
    await page.screenshot({ path: `${shots}/part1.png` });
    await context.close();
  }

  /* ---------- D. classic modes ---------- */
  {
    const { context, page } = await newPage();
    for (const set of ['set-2026-t1-p2', 'studio-73a45d69']) {
      await page.goto(`${origin}/listening/${set}?mode=mean_select`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid=quiz-option]', { timeout: 30000 });
      await page.waitForTimeout(800);
      const detail = await (await authed(`/listening/sets/${set}`)).json();
      const english = detail.sentences[0].text;
      const options = await page.getByTestId('quiz-option').allInnerTexts();
      check(`mean_select ${set}: 4 Vietnamese choices, English text not offered`, options.length === 4 && !options.some((o) => o.includes(english)), `${options.length} options`);
    }
    await page.goto(`${origin}/listening/set-2026-t1-p2?mode=listen_check`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#tour-lp-interaction input', { timeout: 30000 });
    const finish = page.getByTestId('finish-btn');
    check('listen_check "Hoàn thành" is disabled until the words are filled', await finish.isDisabled());
    await page.locator('#tour-lp-interaction input').first().click();
    await page.keyboard.type('x');
    check('clicking a word box lets you type (does not reveal it)', (await page.locator('#tour-lp-interaction input').first().inputValue()) === 'x');
    await context.close();
  }

  /* ---------- E. guided tours ---------- */
  if (!process.env.SKIP_LIBRARY) {
    const { context, page } = await newPage({ tour: true });
    await page.addInitScript(() => localStorage.setItem('toeic_tour_completed_general', 'true'));
    await page.goto(`${origin}/listening`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#tour-ls-grid', { timeout: 30000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { const b = document.querySelector('[aria-label="Hướng dẫn"], #tour-help-button'); (b)?.click(); });
    await page.waitForTimeout(800);
    const steps = [];
    for (let i = 0; i < 12; i += 1) {
      const pop = page.locator('.driver-popover');
      if (!(await pop.count())) break;
      const title = await pop.locator('.driver-popover-title').innerText();
      const text = await pop.locator('.driver-popover-progress-text').innerText().catch(() => '');
      steps.push(`${text}:${title}`);
      const target = await page.evaluate(() => { const el = document.querySelector('.driver-active-element'); return el ? el.id || el.className.toString().slice(0, 30) : null; });
      if (!target) steps.push('NO-TARGET');
      const next = pop.locator('.driver-popover-next-btn');
      await next.click();
      await page.waitForTimeout(450);
    }
    check('library tour points only at real elements', steps.length >= 4 && !steps.includes('NO-TARGET'), steps.join(' | ').slice(0, 300));
    check('tour closes and leaves the page usable', (await page.locator('.driver-overlay, .driver-popover').count()) === 0);
    await page.getByLabel('Tìm bài học').fill('x');
    check('page is clickable after the tour', (await page.getByLabel('Tìm bài học').inputValue()) === 'x');
    await context.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
