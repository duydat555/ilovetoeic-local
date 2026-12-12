// Run: node --test client/tests/listening-qa.test.mjs  (Node 22.18+ strips TypeScript types natively)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultFilters, filterSets, normalizeText } from '../src/components/listening/library/libraryLogic.ts';
import {
  buildMeaningOptions, maskWord, pickTargetWord, transcribeRatio,
} from '../src/components/listening/modes/modeLogic.ts';

const set = (over) => ({
  id: 'x', categoryId: 'ets-2026', categoryName: 'Đề ETS 2026', title: 'Test 1 - Part 2: Hỏi & Đáp', description: '',
  part: 'Part 2', difficulty: 'easy', sentenceCount: 10, completionRate: 0, ...over,
});

test('search ignores accents and punctuation ("hoi dap" finds "Hỏi & Đáp")', () => {
  assert.equal(normalizeText('Hỏi & Đáp!'), 'hoi dap');
  assert.equal(normalizeText('Part 1: Mô tả tranh'), 'part 1 mo ta tranh');
  const sets = [set({ id: 'a' }), set({ id: 'b', title: 'Test 2 - Part 3: Đoạn hội thoại', part: 'Part 3' })];
  assert.deepEqual(filterSets(sets, { ...defaultFilters, query: 'hoi dap' }).map((s) => s.id), ['a']);
  assert.deepEqual(filterSets(sets, { ...defaultFilters, query: 'part 3' }).map((s) => s.id), ['b']);
});

test('transcribe: a word counts once, extra words lower the score', () => {
  assert.equal(transcribeRatio('A three-day vacation.', 'A three-day vacation.'), 1);
  assert.ok(transcribeRatio('a a a a a', 'A three day vacation') < 0.3);
  assert.equal(transcribeRatio('', 'hello world'), 0);
  assert.ok(transcribeRatio('we have so much to talk about plus many extra words here', 'We have so much to talk about') < 0.7);
});

test('word select: target is always inside the sentence and masking never throws', () => {
  assert.equal(pickTargetWord('Everyone really liked it.', ['liked']), 'liked');
  const fallback = pickTargetWord('Everyone really liked it.', []);
  assert.ok('Everyone really liked it.'.includes(fallback), fallback);
  assert.notEqual(pickTargetWord('Hello there', undefined), 'report');
  assert.equal(maskWord('Where is the conference being held?', 'conference'), 'Where is the _______ being held?');
  assert.doesNotThrow(() => maskWord('It costs $5 (approx.)', '(approx.'));
  assert.doesNotThrow(() => maskWord('It costs $5', '$5'));
});

test('meaning select: the right answer is not the only one in the learner language', () => {
  const noShuffle = (items) => [...items];
  const opts = buildMeaningOptions('Hội nghị ở đâu?', ['Không, tôi không biết.', 'Vâng.'], ['Một kỳ nghỉ.', 'Tại khách sạn.', 'Hội nghị ở đâu?'], noShuffle);
  assert.equal(opts.length, 4);
  assert.ok(opts.includes('Hội nghị ở đâu?'));
  assert.equal(new Set(opts).size, 4);
  // Studio sets have no stored wrong choices: fall back to other sentences.
  const studio = buildMeaningOptions('Chào mừng bạn.', [], ['A', 'B', 'C', 'D'], noShuffle);
  assert.equal(studio.length, 4);
  assert.deepEqual(buildMeaningOptions('Only', [], [], noShuffle), ['Only']);
});
