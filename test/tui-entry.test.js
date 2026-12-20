import test from 'node:test';
import assert from 'node:assert/strict';
import { runTui } from '../src/tui/index.js';

test('runTui menolak terminal non-interaktif', async () => {
  await assert.rejects(
    runTui({ input: { isTTY: false }, output: { isTTY: false } }),
    /terminal interaktif/,
  );
});
