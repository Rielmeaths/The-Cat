import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnectDelay } from '../src/lib/backoff.js';

test('reconnectDelay berhenti pada status sesi logout atau tidak valid', () => {
  for (const statusCode of [401, 403, 411, 440]) {
    assert.equal(reconnectDelay(statusCode, 1), null);
  }
});

test('reconnectDelay langsung menyambung ulang setelah restartRequired', () => {
  assert.equal(reconnectDelay(515, 1), 0);
});

test('reconnectDelay memakai backoff eksponensial dengan batas atas', () => {
  assert.equal(reconnectDelay(408, 1), 1000);
  assert.equal(reconnectDelay(408, 2), 2000);
  assert.equal(reconnectDelay(408, 3), 4000);
  assert.equal(reconnectDelay(500, 4), 8000);
  assert.equal(reconnectDelay(undefined, 6), 30_000);
  assert.equal(reconnectDelay(503, 20), 30_000);
});

test('reconnectDelay memperlakukan attempt tidak valid sebagai percobaan pertama', () => {
  assert.equal(reconnectDelay(408, 0), 1000);
  assert.equal(reconnectDelay(408, -3), 1000);
  assert.equal(reconnectDelay(408, 1.5), 1000);
});
