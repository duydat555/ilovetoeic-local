// Run: node --test tests/coach-logic.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cardPosition, computeRect, isDone, markDone, nextVisibleIndex, pickPlacement, storageKeyFor,
} from '../src/components/onboarding/coachLogic.ts';

const vp = { width: 1000, height: 800 };
const card = { width: 340, height: 180 };
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('computeRect pads and clamps to the viewport', () => {
  assert.deepEqual(computeRect({ left: 100, top: 100, width: 200, height: 50 }, vp, 8), { left: 92, top: 92, width: 216, height: 66 });
  assert.deepEqual(computeRect({ left: 2, top: -10, width: 50, height: 50 }, vp, 8), { left: 0, top: 0, width: 60, height: 48 });
  assert.deepEqual(computeRect({ left: 900, top: 700, width: 200, height: 200 }, vp, 8), { left: 892, top: 692, width: 108, height: 108 });
});

test('pickPlacement honours the preference when it fits, else picks a side with room', () => {
  const mid = { left: 300, top: 300, width: 200, height: 100 };
  assert.equal(pickPlacement(mid, vp, card, 'auto'), 'bottom');
  assert.equal(pickPlacement(mid, vp, card, 'top'), 'top');
  const low = { left: 300, top: 650, width: 200, height: 100 };
  assert.equal(pickPlacement(low, vp, card, 'bottom'), 'top');
  const tall = { left: 20, top: 0, width: 200, height: 800 };
  assert.equal(pickPlacement(tall, vp, card, 'auto'), 'right');
});

test('cardPosition stays inside the viewport', () => {
  const r = { left: 900, top: 100, width: 90, height: 50 };
  const p = cardPosition(r, vp, card, 'bottom');
  assert.equal(p.left, 1000 - 340 - 16);
  assert.equal(p.top, 164);
  assert.ok(cardPosition({ left: 0, top: 0, width: 10, height: 10 }, vp, card, 'top').top >= 16);
});

test('nextVisibleIndex skips hidden steps and reports the ends', () => {
  const v = [true, false, true, false];
  assert.equal(nextVisibleIndex(v, 0, 1), 2);
  assert.equal(nextVisibleIndex(v, 2, 1), -1);
  assert.equal(nextVisibleIndex(v, 2, -1), 0);
  assert.equal(nextVisibleIndex(v, 0, -1), -1);
  assert.equal(nextVisibleIndex([], -1, 1), -1);
});

test('storage helpers use toeic_coach_<key> and never throw', () => {
  assert.equal(storageKeyFor('listening-library'), 'toeic_coach_listening-library');
  const s = mem();
  assert.equal(isDone(s, 'a'), false);
  markDone(s, 'a');
  assert.equal(s.getItem('toeic_coach_a'), 'done');
  assert.equal(isDone(s, 'a'), true);
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.equal(isDone(bad, 'a'), false);
  assert.doesNotThrow(() => markDone(bad, 'a'));
  assert.equal(isDone(null, 'a'), false);
});
