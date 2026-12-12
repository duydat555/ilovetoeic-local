// Run: node --test client/tests/shadow-logic.test.mjs  (Node 22.18+ strips TypeScript types natively)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activeWordAt, applyPartial, isPlayableVideoFile, buildWav, clampExtend, estimateWordTimings, initialShadowState, isPass,
  mapServerError, resolveWordTimings, scoreLabel, shadowReducer,
} from '../src/components/listening/shadowing/shadowLogic.ts';

const run = (actions, state = initialShadowState('I like to schedule it')) => actions.reduce(shadowReducer, state);
const w = (i, word, state, score = null) => ({ i, word, state, score });

test('score labels use the 80 / 60 bands and 70 is the pass mark', () => {
  assert.equal(scoreLabel(95).label, 'Tốt');
  assert.equal(scoreLabel(80).label, 'Tốt');
  assert.equal(scoreLabel(79).label, 'Khá');
  assert.equal(scoreLabel(60).label, 'Khá');
  assert.equal(scoreLabel(59).label, 'Cần luyện');
  assert.equal(scoreLabel(59).tone, 'bad');
  assert.equal(isPass(70), true);
  assert.equal(isPass(69), false);
  assert.equal(isPass(null), false);
});

test('a full turn goes idle -> connecting -> listening -> scoring -> result', () => {
  let s = run([{ type: 'start' }]);
  assert.equal(s.phase, 'connecting');
  assert.equal(s.turn, 1);
  s = run([{ type: 'ready' }], s);
  assert.equal(s.phase, 'listening');
  s = run([{ type: 'partial', cursor: 2, heard: 'i like', words: [w(0, 'I', 'ok', 90), w(1, 'like', 'bad', 40), w(2, 'to', 'current'), w(3, 'schedule', 'pending'), w(4, 'it', 'pending')] }], s);
  assert.deepEqual(s.words.map((x) => x.state), ['ok', 'bad', 'current', 'pending', 'pending']);
  assert.equal(s.cursor, 2);
  s = run([{ type: 'stop' }], s);
  assert.equal(s.phase, 'scoring');
  s = run([{ type: 'final', score: 73.4, duration: 3, words: [
    { i: 0, word: 'I', state: 'ok', score: 90 }, { i: 1, word: 'like', state: 'bad', score: 40, tip: 'Đọc dài hơn', phonemes: [{ expected: 'aɪ', heard: 'a', ok: false }] },
    { i: 2, word: 'to', state: 'ok', score: 80 }, { i: 3, word: 'schedule', state: 'ok', score: 75 }, { i: 4, word: 'it', state: 'bad', score: 0 },
  ] }], s);
  assert.equal(s.phase, 'result');
  assert.equal(s.score, 73);
  assert.equal(s.words[1].tip, 'Đọc dài hơn');
  assert.equal(s.words[4].state, 'bad');
});

test('the server may finish a turn on its own (silence) straight from listening', () => {
  const s = run([{ type: 'start' }, { type: 'ready' }, { type: 'final', score: 55, words: [{ i: 0, word: 'I', state: 'ok', score: 90 }] }]);
  assert.equal(s.phase, 'result');
  assert.equal(s.words.length, 1);
});

test('late or stray events never revive a finished or idle turn', () => {
  assert.equal(run([{ type: 'partial', cursor: 1, words: [] }]).phase, 'idle');
  assert.equal(run([{ type: 'final', score: 90, words: [] }]).phase, 'idle');
  const done = run([{ type: 'start' }, { type: 'ready' }, { type: 'final', score: 90, words: [] }]);
  assert.equal(shadowReducer(done, { type: 'partial', cursor: 1, words: [w(0, 'x', 'ok')] }), done);
  assert.equal(shadowReducer(done, { type: 'socket_closed' }), done);
  assert.equal(shadowReducer(done, { type: 'cancel' }), done);
});

test('timeout, errors and a dropped socket end in the error phase with friendly text', () => {
  const t = run([{ type: 'start' }, { type: 'ready' }, { type: 'timeout' }]);
  assert.equal(t.phase, 'error');
  assert.match(t.error.message, /nói/);
  assert.ok(t.words.every((x) => x.state === 'pending'));
  const e = run([{ type: 'start' }, { type: 'error', code: 'already_active', message: 'x' }]);
  assert.equal(e.error.code, 'already_active');
  assert.match(e.error.message, /cửa sổ khác/);
  const c = run([{ type: 'start' }, { type: 'ready' }, { type: 'socket_closed' }]);
  assert.equal(c.error.code, 'socket_closed');
  assert.equal(run([{ type: 'socket_closed' }]).phase, 'idle');
  const again = shadowReducer(c, { type: 'start' });
  assert.equal(again.phase, 'connecting');
  assert.equal(again.error, null);
});

test('start is ignored while a turn is already running and reset clears everything', () => {
  const s = run([{ type: 'start' }]);
  assert.equal(shadowReducer(s, { type: 'start' }), s);
  const r = shadowReducer(s, { type: 'reset', text: 'Hello there' });
  assert.equal(r.phase, 'idle');
  assert.equal(r.words.length, 2);
});

test('applyPartial keeps earlier tips and treats unknown states as pending', () => {
  const base = [{ i: 0, word: 'a', state: 'bad', score: 10, tip: 'tip' }];
  const out = applyPartial(base, [{ i: 0, word: 'a', state: 'bad', score: 12 }, { i: 1, word: 'b', state: 'weird' }]);
  assert.equal(out[0].tip, 'tip');
  assert.equal(out[1].state, 'pending');
  assert.equal(applyPartial(base, []), base);
});

test('mapServerError covers every contract code and falls back safely', () => {
  for (const code of ['auth', 'feature_off', 'bad_text', 'ai_unavailable', 'already_active', 'frame_too_large', 'audio_too_long']) {
    assert.ok(mapServerError(code).message.length > 10, code);
  }
  assert.equal(mapServerError('auth').retry, false);
  assert.equal(mapServerError('audio_too_long').retry, true);
  assert.match(mapServerError('???', 'Something broke').message, /thử lại/);
  assert.equal(mapServerError(undefined, 'Máy chủ AI hiện không phản hồi.').message, 'Máy chủ AI hiện không phản hồi.');
});

test('estimated word timings fill the segment, in order, longer words get longer', () => {
  const t = estimateWordTimings(['a', 'wonderful', 'day'], 10, 12);
  assert.equal(t.length, 3);
  assert.ok(Math.abs(t[0].start - 10) < 1e-9);
  assert.ok(Math.abs(t[2].end - 12) < 1e-9);
  assert.ok(t[1].end - t[1].start > t[0].end - t[0].start);
  assert.ok(t[0].end <= t[1].start + 1e-9 && t[1].end <= t[2].start + 1e-9);
  assert.deepEqual(estimateWordTimings([], 0, 1), []);
});

test('resolveWordTimings uses real marks only when the counts match', () => {
  const marks = [{ start: 1, end: 1.4 }, { start: 1.5, end: 2 }];
  assert.deepEqual(resolveWordTimings(['a', 'b'], marks, 1, 2), marks);
  assert.equal(resolveWordTimings(['a', 'b', 'c'], marks, 1, 2).length, 3);
  assert.equal(resolveWordTimings(['a', 'b'], null, 1, 2).length, 2);
});

test('activeWordAt follows the clock and holds the last started word in gaps', () => {
  const t = [{ start: 1, end: 1.5 }, { start: 1.7, end: 2 }, { start: 2.2, end: 3 }];
  assert.equal(activeWordAt(t, 0.5), -1);
  assert.equal(activeWordAt(t, 1.0), 0);
  assert.equal(activeWordAt(t, 1.6), 0);
  assert.equal(activeWordAt(t, 1.7), 1);
  assert.equal(activeWordAt(t, 9), 2);
  assert.equal(activeWordAt([], 1), -1);
});

test('buildWav writes a valid 16 kHz mono PCM16 header and the samples', () => {
  const a = new Int16Array([1, -2, 3]).buffer;
  const b = new Int16Array([4]).buffer;
  const wav = buildWav([a, b]);
  const v = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), 8);
  assert.equal(v.getUint32(4, true), 36 + 8);
  assert.equal(wav.length, 44 + 8);
  assert.deepEqual([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)], [1, -2, 3, 4]);
  assert.equal(buildWav([]).length, 44);
});

test('extending the end of a sentence moves in 0.3 s steps and stops at 1.2 s', () => {
  let x = 0;
  const seen = [];
  for (let i = 0; i < 6; i++) { x = clampExtend(x); seen.push(x); }
  assert.deepEqual(seen, [0.3, 0.6, 0.9, 1.2, 1.2, 1.2]);
});

test('matchVocabWords underlines words and phrases, tolerating simple inflections', async () => {
  const { matchVocabWords } = await import('../src/components/listening/shadowing/shadowLogic.ts');
  const words = 'That brings us to the end of today’s meeting.'.split(' ');
  const m = matchVocabWords(words, ['bring to an end', 'meeting']);
  assert.equal(m[words.indexOf('meeting.')], 1);
  assert.equal(m[0], -1);
  const m2 = matchVocabWords('We received several applications.'.split(' '), ['application', 'vacant']);
  assert.deepEqual(m2, [-1, -1, -1, 0]);
  const m3 = matchVocabWords('Make sure it is on time.'.split(' '), ['on time']);
  assert.deepEqual(m3, [-1, -1, -1, -1, 0, 0]);
});

test('isPlayableVideoFile accepts hosted video files only', () => {
  for (const url of ['/media/studio/p/source.mp4', 'https://cdn.example.com/a/clip.WEBM?x=1', '/media/a.mov', 'http://localhost:8000/media/x.m4v']) {
    assert.equal(isPlayableVideoFile(url), true, url);
  }
  for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', '/media/studio/p/source.mp3', '/media/video.mp4.html', '', null, undefined, 'http://']) {
    assert.equal(isPlayableVideoFile(url), false, String(url));
  }
});
