// Run: node --test client/tests/library-logic.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  continueInfo, continueSets, defaultFilters, doneCount, filterSets, levelOf, needsReview, normalizeText, testNumberOf,
} from '../src/components/listening/library/libraryLogic.ts';

const mk = (over) => ({
  id: 'x', categoryId: 'c1', categoryName: 'Công sở', title: 'Họp nhóm', description: '', part: 'Part 3',
  difficulty: 'medium', sentenceCount: 10, completionRate: 0, ...over,
});

test('normalizeText ignores Vietnamese diacritics', () => {
  assert.equal(normalizeText('Phỏng  vấn Đời'), 'phong van doi');
});

test('search, level and category filters really filter', () => {
  const sets = [
    mk({ id: 'a', title: 'Phỏng vấn xin việc', difficulty: 'easy' }),
    mk({ id: 'b', title: 'Họp nhóm', categoryId: 'c2' }),
    mk({ id: 'c', title: 'Đàm phán', difficulty: 'hard' }),
  ];
  assert.deepEqual(filterSets(sets, { ...defaultFilters, query: 'phong van' }).map((s) => s.id), ['a']);
  assert.deepEqual(filterSets(sets, { ...defaultFilters, level: 3 }).map((s) => s.id), ['c']);
  assert.deepEqual(filterSets(sets, { ...defaultFilters, category: 'c2' }).map((s) => s.id), ['b']);
  assert.equal(filterSets(sets, defaultFilters).length, 3);
});

test('part categories also match by part, tests by id', () => {
  const sets = [mk({ id: 'set-ets-t3-p1', categoryId: 'ets-2026', part: 'Part 1' }), mk({ id: 'set-ets-t4-p1', part: 'Part 2' })];
  assert.equal(testNumberOf('set-ets-t3-p1'), 3);
  assert.equal(testNumberOf('lesson-1'), null);
  assert.equal(filterSets(sets, { ...defaultFilters, category: 'part1-photographs' }).length, 1);
  assert.equal(filterSets(sets, { ...defaultFilters, test: 4 })[0].id, 'set-ets-t4-p1');
  assert.equal(filterSets(sets, { ...defaultFilters, part: 'Part 2' }).length, 1);
});

test('status filters use shadowing and dictation progress', () => {
  const sets = [
    mk({ id: 'n' }),
    mk({ id: 'l', shadowingRate: 40 }),
    mk({ id: 'd', completionRate: 100 }),
  ];
  const ids = (status) => filterSets(sets, { ...defaultFilters, status }).map((s) => s.id);
  assert.deepEqual(ids('new'), ['n']);
  assert.deepEqual(ids('learning'), ['l']);
  assert.deepEqual(ids('done'), ['d']);
});

test('needsReview: finished sets come back after 3 days', () => {
  const now = Date.parse('2026-01-10T00:00:00Z');
  assert.equal(needsReview(mk({ completionRate: 100, lastStudiedAt: '2026-01-01T00:00:00Z' }), now), true);
  assert.equal(needsReview(mk({ completionRate: 100, lastStudiedAt: '2026-01-09T00:00:00Z' }), now), false);
  assert.equal(needsReview(mk({}), now), false);
});

test('continueSets sorts by last studied across both modes', () => {
  const sets = [
    mk({ id: 'old', completionRate: 30, lastStudiedAt: '2026-01-01T00:00:00Z' }),
    mk({ id: 'new', shadowingRate: 20, shadowingLastStudiedAt: '2026-01-05T00:00:00Z' }),
    mk({ id: 'done', completionRate: 100 }),
  ];
  assert.deepEqual(continueSets(sets).map((s) => s.id), ['new', 'old']);
  assert.equal(continueSets(sets, 1).length, 1);
});

test('continueInfo picks the mode studied last and clamps the sentence number', () => {
  const s = mk({ sentenceCount: 14, completionRate: 30, lastSentenceIndex: 99, lastStudiedAt: '2026-01-01T00:00:00Z' });
  assert.deepEqual(continueInfo(s), { mode: 'dictation', rate: 30, sentenceNumber: 14 });
  const t = mk({ sentenceCount: 14, shadowingRate: 40, shadowingSentenceIndex: 5, shadowingLastStudiedAt: '2026-01-02T00:00:00Z' });
  assert.deepEqual(continueInfo(t), { mode: 'shadowing', rate: 40, sentenceNumber: 6 });
});

test('levelOf and doneCount', () => {
  assert.equal(levelOf({ difficulty: 'easy' }), 1);
  assert.equal(levelOf({ difficulty: 'hard' }), 3);
  assert.equal(doneCount(50, 14), 7);
  assert.equal(doneCount(100, 14), 14);
});
