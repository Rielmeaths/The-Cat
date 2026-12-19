import test from 'node:test';
import assert from 'node:assert/strict';
import { createSentIds } from '../src/lib/sent-ids.js';

test('createSentIds mencatat dan memeriksa ID', () => {
  const sent = createSentIds();
  sent.add('abc');
  assert.equal(sent.has('abc'), true);
  assert.equal(sent.has('lain'), false);
});

test('createSentIds mengabaikan ID kosong', () => {
  const sent = createSentIds();
  sent.add('');
  sent.add(null);
  assert.equal(sent.size, 0);
});

test('createSentIds membatasi panjang set dengan membuang ID tertua', () => {
  const sent = createSentIds({ max: 2 });
  sent.add('a');
  sent.add('b');
  sent.add('c');
  assert.equal(sent.size, 2);
  assert.equal(sent.has('a'), false);
  assert.equal(sent.has('b'), true);
  assert.equal(sent.has('c'), true);
});
