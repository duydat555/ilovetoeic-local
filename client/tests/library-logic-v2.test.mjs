// Run: node --test client/tests/library-logic-v2.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SKILLS, applyFilters, buildBoard, buildPartStats, buildResume, daysAgo, defaultViewFilters, formatDuration, isReviewSet, kindOf,
  lessonHref, lessonMode, normalizeText, partNumberOf, recommendedSkill, reviewLabel, reviewRail, segmentRates, sortSets, statusFor, weekdayLabel,
} from '../src/components/listening/library/libraryLogic.ts';

const mp = (...r) => Object.fromEntries(['shadowing', 'dictation', 'choose', 'copy', 'full'].map((k, i) => [k, { rate: (r[i] ?? 0) / 100, done: 0, best: null }]));
const mk = (o) => ({ id: 'x', categoryId: 'c', title: 'Bài', difficulty: 'medium', sentenceCount: 10, completionRate: 0, ...o });

test('skill to mode mapping: choose opens mean_select, copy is transcribe', () => {
  const m = Object.fromEntries(SKILLS.map((s) => [s.key, s.mode]));
  assert.deepEqual(m, { shadowing: 'shadowing', dictation: 'dictation', choose: 'mean_select', copy: 'transcribe', full: 'listen_full' });
  assert.equal(lessonHref('a', lessonMode(mk({ id: 'a' }), 'choose')), '/listening/a?mode=mean_select');
});

test('lessonMode: skill beats lastMode beats recommendation; unstarted ignores lastMode', () => {
  const started = mk({ modeProgress: mp(40), lastMode: 'transcribe' });
  assert.equal(lessonMode(started, null), 'transcribe');
  assert.equal(lessonMode(started, 'full'), 'listen_full');
  assert.equal(lessonMode(mk({ id: 'studio-1', kind: 'podcast' }), null), 'listen_full');
  assert.equal(lessonMode(mk({ id: 'set-ets-2026-t1-p1', modeProgress: mp(0), lastMode: 'dictation' }), null), 'mean_select');
});

test('kind and part tolerate old and new servers', () => {
  assert.equal(kindOf(mk({ id: 'studio-9' })), 'podcast');
  assert.equal(kindOf(mk({ id: 'studio-9', hasVideo: true })), 'video');
  assert.equal(kindOf(mk({ id: 'set-2026-t1-p3' })), 'ets');
  assert.equal(kindOf(mk({ kind: 'other' })), 'other');
  assert.equal(partNumberOf(mk({ part: 3 })), 3);
  assert.equal(partNumberOf(mk({ part: 'Part 2' })), 2);
  assert.equal(partNumberOf(mk({ part: null, id: 'set-2026-t4-p4' })), 4);
  assert.equal(partNumberOf(mk({ part: null, id: 'studio-1' })), null);
  assert.equal(recommendedSkill(mk({ id: 'set-2026-t1-p3', part: 3 })), 'dictation');
});

test('segmentRates uses modeProgress (0..1) and falls back to legacy rates', () => {
  assert.deepEqual(segmentRates(mk({ modeProgress: mp(42, 20, 0, 0, 100) })), [42, 20, 0, 0, 100]);
  assert.deepEqual(segmentRates(mk({ shadowingRate: 60, completionRate: 30 })), [60, 30, 0, 0, 0]);
  assert.equal(statusFor(mk({ modeProgress: mp(0) }), null), 'new');
  assert.equal(statusFor(mk({ modeProgress: mp(95, 0, 0, 0, 0) }), 'shadowing'), 'done');
  assert.equal(statusFor(mk({ modeProgress: mp(95) }), 'dictation'), 'new');
});

test('needsReview display: server flag wins, label shows weak count', () => {
  assert.equal(isReviewSet(mk({ needsReview: true })), true);
  assert.equal(isReviewSet(mk({ needsReview: false, shadowingRate: 50 })), false);
  assert.equal(reviewLabel(mk({ weakCount: 5 })), '5 câu cần ôn');
  assert.equal(reviewLabel(mk({})), 'Cần ôn');
  const now = Date.now();
  const sets = [mk({ id: 'a', needsReview: true, lastStudiedAt: new Date(now - 1e8).toISOString() }), mk({ id: 'b', needsReview: true, lastStudiedAt: new Date(now - 5e8).toISOString() }), mk({ id: 'c' })];
  assert.deepEqual(reviewRail(sets).map((s) => s.id), ['b', 'a']);
});

test('filters: source, part, level, status, diacritic-insensitive search with punctuation', () => {
  const sets = [
    mk({ id: 'set-2026-t1-p2', title: 'Test 1 - Part 2: Hỏi & Đáp', part: 2, difficulty: 'easy', modeProgress: mp(100) }),
    mk({ id: 'set-2026-t1-p3', title: 'Test 1 - Part 3: Đoạn hội thoại', part: 3, modeProgress: mp(30) }),
    mk({ id: 'studio-1', title: 'Phỏng vấn xin việc', kind: 'video', part: null, difficulty: 'hard', needsReview: true }),
  ];
  const ids = (f, skill = null) => applyFilters(sets, { ...defaultViewFilters, ...f }, skill).map((s) => s.id);
  assert.deepEqual(ids({ query: 'hoi dap' }), ['set-2026-t1-p2']);
  assert.deepEqual(ids({ query: 'part 3' }), ['set-2026-t1-p3']);
  assert.deepEqual(ids({ query: 'phong van' }), ['studio-1']);
  assert.deepEqual(ids({ source: 'ets' }).length, 2);
  assert.deepEqual(ids({ source: 'studio' }), ['studio-1']);
  assert.deepEqual(ids({ part: 3 }), ['set-2026-t1-p3']);
  assert.deepEqual(ids({ level: 1 }), ['set-2026-t1-p2']);
  assert.deepEqual(ids({ status: 'review' }), ['studio-1']);
  assert.deepEqual(ids({ status: 'done' }, 'shadowing'), ['set-2026-t1-p2']);
  assert.deepEqual(ids({ status: 'learning' }, 'shadowing'), ['set-2026-t1-p3']);
  assert.equal(normalizeText('Hỏi & Đáp'), 'hoi dap');
});

test('sort and view models', () => {
  const sets = [
    mk({ id: 'a', title: 'B', orderIndex: 1, difficulty: 'hard' }),
    mk({ id: 'b', title: 'A', orderIndex: 2, difficulty: 'easy', modeProgress: mp(40), lastStudiedAt: '2026-01-02T00:00:00Z' }),
    mk({ id: 'c', title: 'C', orderIndex: 0, difficulty: 'medium', modeProgress: mp(90), lastStudiedAt: '2026-01-05T00:00:00Z' }),
  ];
  assert.deepEqual(sortSets(sets, 'suggested', null).map((s) => s.id), ['c', 'b', 'a']);
  assert.deepEqual(sortSets(sets, 'title', null).map((s) => s.id), ['b', 'a', 'c']);
  assert.deepEqual(sortSets(sets, 'difficulty', null).map((s) => s.id), ['b', 'c', 'a']);
  assert.deepEqual(sortSets(sets, 'progress', 'shadowing').map((s) => s.id), ['c', 'b', 'a']);
  const board = buildBoard(sets, null);
  assert.deepEqual(board.map((c) => c.total), [1, 1, 1]);
  assert.equal(board[2].level, 3);
  const parts = buildPartStats([mk({ id: 'set-2026-t1-p1', part: 1, kind: 'ets', modeProgress: mp(50) }), mk({ id: 'set-2026-t2-p1', part: 1, kind: 'ets' })]);
  assert.equal(parts[0].total, 2); assert.equal(parts[0].started, 1); assert.equal(parts[1].total, 0);
});

test('resume from summary, or from the latest unfinished set', () => {
  const r = buildResume({ setId: 's', title: 'T', mode: 'shadowing', sentenceIndex: 46, total: 112, hasVideo: true, coverImage: null }, []);
  assert.equal(r.sentenceNumber, 47); assert.equal(r.total, 112);
  assert.equal(buildResume(null, []), null);
  const f = buildResume(null, [mk({ id: 'q', shadowingRate: 40, shadowingSentenceIndex: 3, shadowingLastStudiedAt: '2026-01-01T00:00:00Z' })]);
  assert.equal(f.setId, 'q'); assert.equal(f.mode, 'shadowing'); assert.equal(f.sentenceNumber, 4);
});

test('small formatters', () => {
  assert.equal(formatDuration(580), '9:40');
  assert.equal(formatDuration(3725), '1:02:05');
  assert.equal(formatDuration(null), '');
  assert.equal(daysAgo('2026-01-01T00:00:00Z', Date.parse('2026-01-04T12:00:00Z')), 3);
  assert.equal(weekdayLabel('2026-11-15'), 'CN');
  assert.equal(weekdayLabel('2026-11-16'), 'T2');
});
