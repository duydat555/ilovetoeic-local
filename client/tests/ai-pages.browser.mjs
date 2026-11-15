// AI pages (flashcards, ai-practice, practice-by-level cards) in headless Chromium with a synthetic API. Run in the frontend container.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const origin = process.env.APP_ORIGIN || 'http://127.0.0.1:5173';
const output = process.env.SHOT_DIR || '.playwright-mcp/ai-pages';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const FLAGS = Object.fromEntries(['dashboard', 'mock_test', 'vocabulary', 'grammar', 'listening', 'history', 'ranking', 'profile', 'settings', 'feedback', 'ai_voice'].map(k => [k, true]));
const cards = [{ id: 'c1', point: 'Giới từ chỉ thời gian', rule: 'Dùng "by" cho hạn chót, "until" cho hành động kéo dài tới một mốc.', exampleEn: 'Please submit the report by Friday.', exampleVi: 'Vui lòng nộp báo cáo trước thứ Sáu.', reps: 0,
  question: { text: 'All invoices must be submitted ------ the end of the month.', options: { A: 'by', B: 'until', C: 'during', D: 'since' }, correct: 'A' } },
  { id: 'c2', point: 'Từ loại', rule: 'Sau mạo từ cần danh từ.', exampleEn: 'The decision was final.', exampleVi: 'Quyết định đó là cuối cùng.', reps: 1 }];
const prompts = [
  { id: 's1', skill: 'speaking', kind: 'read_aloud', title: 'Thông báo văn phòng', text: 'Attention all staff: the office will be closed on Monday for the national holiday.', seconds: 30 },
  { id: 's2', skill: 'speaking', kind: 'opinion', title: 'Làm việc từ xa', text: 'Do you prefer working from home or at the office? Give reasons.', seconds: 45 },
  { id: 'w1', skill: 'writing', kind: 'email', title: 'Email xin lùi họp', text: 'Write an email to your manager asking to reschedule Thursday\'s meeting.\nMention the reason and propose a new time.', minutes: 10 },
];
const rubric = { content: 4, grammar: 3, vocabulary: 4, fluency: 2, organization: 4, summary: 'Bài viết rõ ý, cần chú ý thì của động từ và liên kết giữa các câu.', tip: 'Dùng thêm từ nối như however, therefore.',
  corrections: [{ original: 'I am agree with you', better: 'I agree with you', note: 'Không dùng "am" trước động từ thường.' }], improved: 'Dear Mr. Lee,\nI would like to ask to move Thursday\'s meeting to Friday at 10 a.m.' };
const words = [{ word: 'Please', score: 94, tip: '', phonemes: [] }, { word: 'check', score: 70, tip: 'Đọc rõ âm /tʃ/ cuối từ.', phonemes: [{ expected: 'tʃ', heard: 'k', ok: false }] }, { word: 'invoice', score: 42, tip: 'Nhấn âm đầu.', phonemes: [{ expected: 'ɪ', heard: null, ok: false }] }];
const attempts = [{ id: 'a1', kind: 'writing', task: 'email', promptId: 'w1', overall: 82, createdAt: new Date().toISOString() }, { id: 'a2', kind: 'speaking', task: 'read_aloud', promptId: 's1', overall: 58, createdAt: new Date().toISOString() }, { id: 'a3', kind: 'pronunciation', task: 'free', promptId: '', overall: 91, createdAt: new Date().toISOString() }];

async function open(path, { viewport, dark, state = {} }) {
  const context = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light' });
  await context.grantPermissions(['microphone']).catch(() => {});
  await context.addInitScript((d) => {
    localStorage.setItem('toeic_master_auth_token', 'synthetic-token');
    localStorage.setItem('toeic_tour_completed_general', 'true');
    localStorage.setItem('toeic_legacy_data_migrated_v3:u1', 'true');
    localStorage.setItem('toeic_master_theme', d ? 'dark' : 'light');
  }, dark);
  await context.route('**/api/v1/**', r => r.fulfill({ status: 503, json: { detail: 'offline' } }));
  await context.route('**/api/v1/auth/me', r => r.fulfill({ json: { user: { id: 'u1', name: 'Học viên', email: 'a@example.invalid', role: 'student', approvalStatus: 'approved', hasValidRankingName: true, xp: 0, streakDays: 0, longestStreak: 0, currentScore: 0, targetScore: 750 } } }));
  await context.route('**/api/v1/features/effective', r => r.fulfill({ json: { success: true, data: { flags: FLAGS, sources: {} } } }));
  await context.route('**/api/v1/ai/flashcards/summary', r => r.fulfill({ json: state.empty ? { total: 0, due: 0, available: 0 } : { total: 12, due: 2, available: 3 } }));
  await context.route('**/api/v1/ai/flashcards/due**', r => r.fulfill({ json: { cards: state.empty ? [] : cards } }));
  await context.route('**/api/v1/ai/practice/prompts', r => r.fulfill({ json: { prompts } }));
  await context.route('**/api/v1/ai/practice/attempts', r => r.fulfill({ json: { attempts } }));
  await context.route('**/api/v1/ai/practice/attempts/a1', r => r.fulfill({ json: { ...attempts[0], promptText: prompts[2].text, response: 'Dear Mr. Lee, I am agree to move the meeting.', result: { rubric } } }));
  await context.route('**/api/v1/ai/practice/writing', r => r.fulfill({ json: { overall: 78, words: 30, rubric, attempt_id: 'a9' } }));
  await context.route('**/api/v1/ai/practice/pronunciation**', r => r.fulfill({ json: { score: 72, duration: 3, heard: 'x', words, attempt_id: 'a8' } }));
  await context.route('**/api/v1/ai/practice/speaking**', r => r.fulfill({ json: { overall: 66, transcript: 'I prefer working from home because it saves time.', seconds: 12, words_per_minute: 118, completeness: 90, pronunciation: { score: 72, duration: 3, heard: 'x', words }, rubric, attempt_id: 'a7' } }));
  await context.route('**/api/v1/ai/recommendations', r => r.fulfill({ json: { items: [], answered: 40, focus: { part: 5, level: 3, mastery: 0.46, answered: 40, reason: 'Bạn hay sai câu về từ loại ở Part 5, nên luyện thêm Level 3.' } } }));
  await context.route('**/api/v1/placement/next', async r => { const h = JSON.parse(r.request().postData() || '{}').history || [];
    r.fulfill({ json: h.length >= 3 ? { done: true, recommended_level: 3, correct: 5, total: 8, last: { correct: true, correct_answer: 'A' } } : { done: false, index: h.length + 1, total: 8, last: h.length ? { correct: false, correct_answer: 'B' } : null, question: { id: 'q' + h.length, text: 'The manager asked us to finish the report ------ Friday.', options: { A: 'by', B: 'until', C: 'during', D: 'since' } } } }); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${origin}${path}`);
  return { context, page, errors };
}
const report = [];
const shot = async (page, name, errors) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  report.push(`${name}: overflowX=${overflow} dark=${dark} errors=${errors.length} ${errors.join(' | ')}`);
};

for (const [vn, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  for (const dark of [false, true]) {
    const t = `${vn}-${dark ? 'dark' : 'light'}`;
    let { context, page, errors } = await open('/ai-flashcards', { viewport, dark });
    await page.waitForSelector('text=Hiện đáp án và quy tắc');
    await shot(page, `flash-card-${t}`, errors);
    await page.click('text=Hiện đáp án và quy tắc');
    await shot(page, `flash-revealed-${t}`, errors);
    await context.close();
    ({ context, page, errors } = await open('/ai-flashcards', { viewport, dark, state: { empty: true } }));
    await page.waitForSelector('text=Bạn chưa có thẻ nào');
    await shot(page, `flash-empty-${t}`, errors);
    await context.close();

    ({ context, page, errors } = await open('/ai-practice', { viewport, dark }));
    await page.waitForSelector('[role=tab]');
    await page.click('text=Ghi âm và chấm phát âm');
    await page.waitForTimeout(1500);
    await shot(page, `practice-pron-recording-${t}`, errors);
    await page.click('text=Dừng và chấm điểm');
    await page.waitForSelector('text=Từ cần luyện lại', { timeout: 8000 }).catch(() => report.push('pronunciation result not reached'));
    await shot(page, `practice-pron-${t}`, errors);
    await page.getByRole('tab', { name: 'Speaking' }).click();
    await page.waitForSelector('#sp-prompt');
    await shot(page, `practice-speaking-${t}`, errors);
    await page.getByRole('tab', { name: 'Writing' }).click();
    await page.waitForSelector('#wr-text');
    await page.fill('#wr-text', 'Dear Mr. Lee, I am agree to move the meeting to Friday because I have a client visit on Thursday.');
    await shot(page, `practice-writing-${t}`, errors);
    await page.click('text=Nộp bài và nhận xét');
    await page.waitForSelector('text=Lỗi cần sửa');
    await shot(page, `practice-writing-result-${t}`, errors);
    await page.getByRole('tab', { name: 'Lịch sử' }).click();
    await page.click('text=82');
    await shot(page, `practice-history-${t}`, errors);
    // keyboard navigation of tabs
    await page.getByRole('tab', { name: 'Lịch sử' }).focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(300);
    report.push(`${t} keyboard: ${await page.getByRole('tab', { selected: true }).innerText()}`);
    await context.close();

    ({ context, page, errors } = await open('/practice-by-level', { viewport, dark }));
    await page.waitForSelector('text=Gợi ý cho bạn', { timeout: 15000 }).catch(() => report.push('recommendation not found'));
    await shot(page, `level-top-${t}`, errors);
    if (await page.locator('text=Xếp lớp nhanh').count()) {
      await page.click('text=Xếp lớp nhanh');
      await page.waitForSelector('text=Câu 1/8');
      await shot(page, `level-placement-q-${t}`, errors);
      for (let i = 0; i < 3; i++) { await page.locator('button:has-text("by")').first().click(); await page.waitForTimeout(300); }
      await page.waitForSelector('text=Gợi ý: bắt đầu Part 5').catch(() => {});
      await shot(page, `level-placement-done-${t}`, errors);
    }
    await context.close();
  }
}
if (process.env.PROBE) {}
await browser.close();
console.log(report.join('\n'));
