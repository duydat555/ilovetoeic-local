// Run: node --test client/tests/studio-timeline.test.mjs  (Node 22.18+ strips TypeScript types natively)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addSegment, deleteSegment, formatTime, mergeWithNext, moveSegment, publishProblems, resizeSegment, rulerStep, splitSegment,
} from '../src/components/studio/timelineLogic.ts';

const seg = (id, start, end, text = 'a b c d', words = ['b']) => ({ id, start, end, text, translation: 'vi', words });
const base = () => [seg('s1', 1, 3), seg('s2', 4, 6), seg('s3', 7, 9)];

test('moving stops at the neighbours and at the ends of the recording', () => {
  // s2 is 4-6 (2 s long) and s3 starts at 7, so a big nudge right stops with s2 ending at 7.
  assert.deepEqual(moveSegment(base(), 's2', 5, 10).map((s) => [s.start, s.end]), [[1, 3], [5, 7], [7, 9]]);
  assert.deepEqual(moveSegment(base(), 's1', -5, 10)[0], { ...base()[0], start: 0, end: 2 });
  assert.equal(moveSegment(base(), 's3', 5, 10)[2].end, 10);
  assert.equal(moveSegment(base(), 'nope', 1, 10).length, 3);
});

test('resizing keeps a minimum length and never crosses a neighbour', () => {
  const grown = resizeSegment(base(), 's2', 'end', 99, 10);
  assert.equal(grown[1].end, 7);
  assert.equal(resizeSegment(base(), 's2', 'end', 4.1, 10)[1].end, 4.3);
  assert.equal(resizeSegment(base(), 's2', 'start', 0, 10)[1].start, 3);
  assert.equal(resizeSegment(base(), 's2', 'start', 5.95, 10)[1].start, 5.7);
});

test('splitting shares text and words, and refuses a cut too close to an edge', () => {
  const out = splitSegment([seg('s1', 0, 4, 'one two three four', ['two', 'four'])], 's1', 2);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((s) => s.text), ['one two', 'three four']);
  assert.deepEqual(out.map((s) => s.words), [['two'], ['four']]);
  assert.equal(out[0].translation, 'vi');
  assert.equal(out[1].translation, '');
  assert.equal(new Set(out.map((s) => s.id)).size, 2);
  assert.equal(splitSegment(base(), 's1', 1.1).length, 3);
});

test('merging joins text, translation and words without duplicates', () => {
  const out = mergeWithNext([seg('s1', 0, 1, 'a', ['x']), seg('s2', 1, 2, 'b', ['x', 'y'])], 's1');
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].text, out[0].end, out[0].words], ['a b', 2, ['x', 'y']]);
  assert.equal(mergeWithNext(base(), 's3').length, 3);
});

test('deleting and adding', () => {
  assert.deepEqual(deleteSegment(base(), 's2').map((s) => s.id), ['s1', 's3']);
  const added = addSegment(base(), 2, 12);                 // inside s1, so it lands after it, before s2 (gap 3-4)
  assert.deepEqual(added.map((s) => [s.start, s.end]), [[1, 3], [3, 4], [4, 6], [7, 9]]);
  assert.equal(addSegment([seg('s1', 0, 10)], 5, 10).length, 1);   // no room
});

test('formatting, ruler and publish checks', () => {
  assert.equal(formatTime(75.34), '1:15.3');
  assert.ok(rulerStep(10) * 10 >= 70 && rulerStep(200) <= 0.5);
  const problems = publishProblems([seg('s1', 0, 1, 'ok'), { ...seg('s2', 1, 2), translation: '' }, { ...seg('s3', 2, 3), words: [] }, seg('s4', 3, 4, '')]);
  assert.deepEqual(problems, ['Câu 2: chưa có bản dịch.', 'Câu 3: chưa chọn từ cần điền.', 'Câu 4: chưa có nội dung.']);
  assert.deepEqual(publishProblems([]), ['Chưa có câu nào.']);
});
