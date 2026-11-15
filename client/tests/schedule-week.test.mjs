import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, formatTime, groupByDate, isToday, minutesToText, overlaps, sessionEnd, startOfWeek, toIsoDate, weekDays, weekLabel,
} from '../src/components/schedule/weekLogic.ts';

test('startOfWeek is Monday based', () => {
  assert.equal(toIsoDate(startOfWeek(new Date(2026, 10, 10))), '2026-11-09'); // Tue
  assert.equal(toIsoDate(startOfWeek(new Date(2026, 10, 15))), '2026-11-09'); // Sun
  assert.equal(toIsoDate(startOfWeek(new Date(2026, 10, 9))), '2026-11-09'); // Mon
});

test('addDays crosses months and years', () => {
  assert.equal(toIsoDate(addDays('2026-12-30', 3)), '2027-01-02');
  assert.equal(toIsoDate(addDays(new Date(2026, 2, 1), -1)), '2026-02-28');
});

test('weekDays returns seven consecutive dates', () => {
  const days = weekDays('2026-11-09');
  assert.equal(days.length, 7);
  assert.equal(days[0], '2026-11-09');
  assert.equal(days[6], '2026-11-15');
});

test('time formatting', () => {
  assert.equal(formatTime('7:5'), '07:05');
  assert.equal(minutesToText(90), '1 giờ 30 phút');
  assert.equal(minutesToText(60), '1 giờ');
  assert.equal(minutesToText(45), '45 phút');
  assert.equal(sessionEnd('19:30', 45), '20:15');
});

test('overlaps only within the same day and strictly', () => {
  const a = { date: '2026-11-10', startTime: '19:00', minutes: 30 };
  assert.equal(overlaps(a, { ...a, startTime: '19:29' }), true);
  assert.equal(overlaps(a, { ...a, startTime: '19:30' }), false);
  assert.equal(overlaps(a, { ...a, date: '2026-11-11' }), false);
});

test('groupByDate sorts by time', () => {
  const g = groupByDate([
    { date: 'd1', startTime: '20:00', minutes: 10 },
    { date: 'd1', startTime: '07:00', minutes: 10 },
    { date: 'd2', startTime: '08:00', minutes: 10 },
  ]);
  assert.deepEqual(g.d1.map((s) => s.startTime), ['07:00', '20:00']);
  assert.equal(g.d2.length, 1);
});

test('isToday and weekLabel', () => {
  assert.equal(isToday('2026-11-10', new Date(2026, 10, 10, 23, 59)), true);
  assert.equal(isToday('2026-11-11', new Date(2026, 10, 10)), false);
  assert.equal(weekLabel('2026-11-09'), '09/11 – 15/11/2026');
});
