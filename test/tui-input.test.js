import test from 'node:test';
import assert from 'node:assert/strict';
import { appendInput, backspaceInput, mapKeypress } from '../src/tui/input.js';

test('mapKeypress memetakan tombol khusus dan Ctrl+C', () => {
  assert.deepEqual(mapKeypress(undefined, { name: 'up' }), { name: 'up' });
  assert.deepEqual(mapKeypress(undefined, { name: 'down' }), { name: 'down' });
  assert.deepEqual(mapKeypress('\r', { name: 'return' }), { name: 'enter' });
  assert.deepEqual(mapKeypress(undefined, { name: 'escape' }), { name: 'escape' });
  assert.deepEqual(mapKeypress(undefined, { name: 'backspace' }), { name: 'backspace' });
  assert.deepEqual(mapKeypress(undefined, { name: 'pageup' }), { name: 'pageup' });
  assert.deepEqual(mapKeypress(undefined, { name: 'pagedown' }), { name: 'pagedown' });
  assert.deepEqual(mapKeypress('\x03', { name: 'c', ctrl: true }), { name: 'ctrl-c' });
});

test('mapKeypress meneruskan teks cetak dan mengabaikan tombol lain', () => {
  assert.deepEqual(mapKeypress('a', { name: 'a' }), { name: 'text', char: 'a' });
  assert.deepEqual(mapKeypress(' ', { name: 'space' }), { name: 'text', char: ' ' });
  assert.deepEqual(mapKeypress('7', { name: '7' }), { name: 'text', char: '7' });
  assert.equal(mapKeypress('x', { name: 'x', ctrl: true }), null);
  assert.deepEqual(mapKeypress('\x1b[A', { name: 'up' }), { name: 'up' });
  assert.equal(mapKeypress('', {}), null);
});

test('appendInput dan backspaceInput menyunting teks dengan batas panjang', () => {
  assert.equal(appendInput('', '+62', { digitsOnly: true }), '');
  assert.equal(appendInput('', '628', { digitsOnly: true }), '628');
  assert.equal(appendInput('6281', '+', { digitsOnly: true }), '6281');
  assert.equal(appendInput('6281', 'a', { digitsOnly: true }), '6281');
  assert.equal(appendInput('12345', '67', { digitsOnly: true, maxLength: 6 }), '123456');
  assert.equal(appendInput('Bot', ' #1'), 'Bot #1');
  assert.equal(appendInput('abc', 'def', { maxLength: 4 }), 'abcd');
  assert.equal(backspaceInput('Bot #1'), 'Bot #');
  assert.equal(backspaceInput(''), '');
});
