// Run: node --test client/tests/assistant-ndjson.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNdjsonParser } from '../src/components/assistant/ndjson.ts';

const collect = () => {
  const out = [];
  return { out, parser: createNdjsonParser((o) => out.push(o)) };
};

test('parses several objects in one chunk', () => {
  const { out, parser } = collect();
  parser.push('{"a":1}\n{"b":2}\n');
  assert.deepEqual(out, [{ a: 1 }, { b: 2 }]);
});

test('joins a line split across chunks', () => {
  const { out, parser } = collect();
  parser.push('{"type":"del');
  parser.push('ta","text":"xin ');
  assert.equal(out.length, 0);
  parser.push('chào"}\n');
  assert.deepEqual(out, [{ type: 'delta', text: 'xin chào' }]);
});

test('handles CRLF and blank lines', () => {
  const { out, parser } = collect();
  parser.push('{"a":1}\r\n\r\n\n{"b":2}\r\n');
  assert.deepEqual(out, [{ a: 1 }, { b: 2 }]);
});

test('ignores malformed lines and non-object JSON without throwing', () => {
  const { out, parser } = collect();
  assert.doesNotThrow(() => parser.push('not json\n{"ok":true}\n[1,2]\n"x"\n42\nnull\n{broken\n'));
  assert.deepEqual(out, [{ ok: true }]);
});

test('flush emits a trailing line without newline, once', () => {
  const { out, parser } = collect();
  parser.push('{"a":1}\n{"type":"done"}');
  assert.equal(out.length, 1);
  parser.flush();
  parser.flush();
  assert.deepEqual(out, [{ a: 1 }, { type: 'done' }]);
});

test('flush on an incomplete line drops it silently', () => {
  const { out, parser } = collect();
  parser.push('{"a":');
  assert.doesNotThrow(() => parser.flush());
  assert.deepEqual(out, []);
});

test('keeps unicode intact when split mid-stream', () => {
  const { out, parser } = collect();
  const line = JSON.stringify({ text: 'Thời khóa biểu' }) + '\n';
  parser.push(line.slice(0, 15));
  parser.push(line.slice(15));
  assert.deepEqual(out, [{ text: 'Thời khóa biểu' }]);
});
