// Run: node --test client/tests/assistant-voice.test.mjs  (Node 22.18+ strips TypeScript types natively)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_DICTATION_BYTES, PCM_BYTES_PER_SECOND, WAVE_BARS, appendTranscript, buildSummaryCard, formatClock, formatDuration,
  joinPcm, pcmSeconds, pickCaption, pushWave, tailSentences, transcribeErrorMessage, voiceStatus,
} from '../src/components/assistant/voiceHelpers.ts';

test('the recording limit is 60 seconds of 16 kHz PCM16', () => {
  assert.equal(PCM_BYTES_PER_SECOND, 32000);
  assert.equal(MAX_DICTATION_BYTES, 60 * 32000);
  assert.equal(pcmSeconds(48000), 1.5);
});

test('clock and duration labels', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(75.9), '1:15');
  assert.equal(formatClock(-3), '0:00');
  assert.equal(formatDuration(9), '9 giây');
  assert.equal(formatDuration(75), '1 phút 15 giây');
  assert.equal(formatDuration(120), '2 phút');
});

test('joinPcm keeps order and never exceeds the limit', () => {
  const a = new Uint8Array([1, 2, 3, 4]).buffer;
  const b = new Uint8Array([5, 6, 7, 8]).buffer;
  assert.deepEqual([...new Uint8Array(joinPcm([a, b]))], [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...new Uint8Array(joinPcm([a, b], 6))], [1, 2, 3, 4, 5, 6]);
  assert.equal(joinPcm([]).byteLength, 0);
});

test('dictated text is appended, never replacing what was typed', () => {
  assert.equal(appendTranscript('', 'hello there'), 'hello there');
  assert.equal(appendTranscript('Giải thích giúp mình ', '  since and for '), 'Giải thích giúp mình since and for');
  assert.equal(appendTranscript('abc', '   '), 'abc');
  assert.equal(appendTranscript('abc', 'defghi', 6), 'abc de');
});

test('the waveform keeps the newest bars within bounds', () => {
  let bars = [];
  for (let i = 0; i < WAVE_BARS + 10; i++) bars = pushWave(bars, i / 100);
  assert.equal(bars.length, WAVE_BARS);
  assert.ok(bars.every((h) => h >= 0.12 && h <= 1));
  assert.equal(pushWave([], 5)[0], 1);
  assert.equal(pushWave([], -1)[0], 0.12);
});

test('server errors become friendly Vietnamese', () => {
  assert.match(transcribeErrorMessage(413), /quá dài/);
  assert.equal(transcribeErrorMessage(422, 'Đoạn ghi âm quá ngắn.'), 'Đoạn ghi âm quá ngắn.');
  assert.match(transcribeErrorMessage(422), /chưa nghe rõ/);
  assert.match(transcribeErrorMessage(503), /tạm nghỉ/);
  assert.match(transcribeErrorMessage(500), /thử lại/);
});

test('tailSentences cuts long text at a sentence start', () => {
  assert.equal(tailSentences('Short one.'), 'Short one.');
  const long = `${'First sentence is here. '.repeat(20)}Last one is this.`;
  const tail = tailSentences(long, 60);
  assert.ok(tail.endsWith('Last one is this.'));
  assert.ok(tail.length <= 61);
});

test('caption: the assistant while it talks, the learner while it thinks', () => {
  const entries = [{ role: 'user', text: 'Hello' }, { role: 'assistant', text: 'Hi there.' }];
  assert.deepEqual(pickCaption({ agent: 'ai-speaking', entries }), { kind: 'ai', text: 'Hi there.' });
  assert.deepEqual(pickCaption({ agent: 'thinking', entries }), { kind: 'user', text: 'Hello' });
  assert.deepEqual(pickCaption({ agent: 'listening', entries }), { kind: 'ai', text: 'Hi there.' });
  assert.deepEqual(pickCaption({ agent: 'listening', entries: [] }), { kind: 'none', text: '' });
  assert.equal(pickCaption({ agent: 'ai-speaking', entries: [{ role: 'user', text: 'x' }] }).kind, 'none');
});

test('status chip maps phase and agent', () => {
  assert.equal(voiceStatus('connecting', 'connecting'), 'connecting');
  assert.equal(voiceStatus('live', 'listening'), 'listening');
  assert.equal(voiceStatus('live', 'user-speaking'), 'listening');
  assert.equal(voiceStatus('live', 'thinking'), 'thinking');
  assert.equal(voiceStatus('live', 'ai-speaking'), 'speaking');
  assert.equal(voiceStatus('live', 'muted'), 'muted');
  assert.equal(voiceStatus('ending', 'thinking'), 'ending');
});

test('summary card is derived from the summary event and the spoken lines', () => {
  const card = buildSummaryCard(
    { durationSeconds: 95, turns: 0, available: true,
      mistakes: [{ original: 'I am agree', better: 'I agree', note: 'Không dùng "am".' }, { original: '', better: '', note: 'x' }],
      newWords: [{ word: 'since', meaning_vi: 'từ khi' }, { word: '', meaning_vi: '' }], tip: ' Nói chậm hơn. ' },
    [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hello' }, { role: 'user', text: '  ' }],
  );
  assert.equal(card.durationLabel, '1 phút 35 giây');
  assert.equal(card.turns, 1);
  assert.equal(card.keyPoints.length, 1);
  assert.deepEqual(card.words, [{ word: 'since', meaning: 'từ khi' }]);
  assert.equal(card.tip, 'Nói chậm hơn.');
  assert.equal(card.transcript.length, 2);
  const fallback = buildSummaryCard({ durationSeconds: 0, turns: 3, available: false, mistakes: [], newWords: [], tip: '' }, [], 42);
  assert.equal(fallback.durationLabel, '42 giây');
  assert.equal(fallback.turns, 3);
  assert.equal(fallback.available, false);
});
