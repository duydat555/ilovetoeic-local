// Run inside the frontend container (dev server up): node tests/coach-marks.browser.mjs  (SHOT_DIR, CHROMIUM_PATH, APP_ORIGIN optional)
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const out = process.env.SHOT_DIR || '.playwright-mcp/coach';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const errors = [];

async function open(viewport, dark, qs = '', reduced = false) {
  const ctx = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript((d) => localStorage.setItem('toeic_master_theme', d ? 'dark' : 'light'), dark);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/favicon|Failed to load resource|React Router Future Flag|Reduced Motion enabled/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${origin}/__coach-demo${qs}`, { waitUntil: 'networkidle' });
  return { ctx, page };
}
const card = (p) => p.locator('[role=dialog][aria-modal=true]');

for (const [name, viewport] of [['desktop', { width: 1280, height: 860 }], ['mobile', { width: 390, height: 844 }]]) {
  for (const dark of [false, true]) {
    const tag = `${name}-${dark ? 'dark' : 'light'}`;
    const { ctx, page } = await open(viewport, dark, `?key=t-${tag}`);
    await card(page).waitFor({ timeout: 5000 });
    await page.waitForTimeout(700);
    assert.match(await card(page).innerText(), /Bước 1 \/ 3/i); // hidden step is skipped from the count
    await page.screenshot({ path: `${out}/${tag}-step1.png` });
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(900);
    assert.match(await card(page).innerText(), /Bước 2 \/ 3/i);
    await page.screenshot({ path: `${out}/${tag}-step2.png` });
    await page.getByRole('button', { name: 'Tiếp theo' }).click();
    await page.waitForTimeout(1000);
    assert.match(await card(page).innerText(), /Bước 3 \/ 3/i);
    await page.screenshot({ path: `${out}/${tag}-step3.png` });
    // dim click must not close
    await page.mouse.click(5, 5);
    assert.equal(await card(page).count(), 1);
    await page.getByRole('button', { name: 'Hoàn tất' }).click();
    await page.waitForTimeout(600);
    assert.equal(await card(page).count(), 0);
    assert.equal(await page.evaluate((k) => localStorage.getItem(`toeic_coach_t-${k}`), tag), 'done');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), 'visible');
    await ctx.close();
  }
}

{ // already done: nothing shows; Escape stores done; skipped middle step; replay via forceOpen
  const { ctx, page } = await open({ width: 1280, height: 860 }, false, '?key=esc&skip=1');
  await card(page).waitFor();
  assert.match(await card(page).innerText(), /Bước 1 \/ 2/i);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/desktop-light-skipped.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  assert.equal(await card(page).count(), 0);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  assert.equal(await card(page).count(), 0);
  await page.click('#demo-replay');
  await card(page).waitFor();
  const focused = await page.evaluate(() => document.activeElement?.closest('[role=dialog]') !== null);
  await page.waitForTimeout(100);
  assert.ok(focused || await page.evaluate(() => document.activeElement?.closest('[role=dialog]') !== null), 'focus moves into the card');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'demo-replay', 'focus restored');
  await ctx.close();
}
{ // reduced motion still works
  const { ctx, page } = await open({ width: 390, height: 844 }, false, '?key=rm', true);
  await card(page).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.equal(await card(page).count(), 0);
  await ctx.close();
}
await browser.close();
assert.deepEqual(errors, [], `console problems: ${errors.join(' | ')}`);
console.log('coach-marks browser checks passed');
