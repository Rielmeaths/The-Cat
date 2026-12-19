import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutgoingLimiter } from '../src/lib/outgoing.js';

test('createOutgoingLimiter memberi jeda dan membatasi jumlah per menit', async () => {
  let current = 0;
  const waits = [];
  const sleep = async (ms) => {
    waits.push(ms);
    current += ms;
  };
  const limit = createOutgoingLimiter({
    minGapMs: 100,
    maxPerMinute: 2,
    windowMs: 1000,
    now: () => current,
    sleep,
  });

  const sent = [];
  const send = (label) => limit(() => {
    sent.push([label, current]);
    return label;
  });

  const results = await Promise.all([send('a'), send('b'), send('c')]);
  assert.deepEqual(results, ['a', 'b', 'c']);
  assert.deepEqual(waits, [100, 900]);
  assert.deepEqual(sent, [
    ['a', 0],
    ['b', 100],
    ['c', 1000],
  ]);
});

test('createOutgoingLimiter melanjutkan antrean setelah pengiriman gagal', async () => {
  const limit = createOutgoingLimiter({ minGapMs: 0, maxPerMinute: 10 });
  await assert.rejects(limit(() => Promise.reject(new Error('gagal'))), /gagal/);
  assert.equal(await limit(() => 'ok'), 'ok');
});
