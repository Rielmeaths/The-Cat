import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState,
  currentMode,
  menuItems,
  selectedMenuItem,
  statusLabel,
} from '../src/tui/state.js';

test('createInitialState membuat state menu yang berhenti', () => {
  const state = createInitialState({ env: { PREFIX: '!' } });
  assert.equal(state.screen, 'menu');
  assert.equal(state.status, 'stopped');
  assert.equal(state.menuIndex, 0);
  assert.deepEqual(state.env, { PREFIX: '!' });
  assert.deepEqual(state.logs, []);
  assert.equal(state.busy, false);
});

test('statusLabel menerjemahkan status koneksi', () => {
  assert.equal(statusLabel('stopped'), 'Berhenti');
  assert.equal(statusLabel('connecting'), 'Menghubungkan...');
  assert.equal(statusLabel('pairing'), 'Menunggu kode pairing');
  assert.equal(statusLabel('connected'), 'Terhubung');
  assert.equal(statusLabel('reconnecting', 3000), 'Menyambung ulang (3 dtk)');
  assert.equal(statusLabel('error'), 'Gagal');
  assert.equal(statusLabel('tidak-dikenal'), 'tidak-dikenal');
});

test('currentMode membaca BOT_MODE dan default self', () => {
  assert.equal(currentMode({}), 'self');
  assert.equal(currentMode({ BOT_MODE: 'PRIVATE' }), 'private');
  assert.equal(currentMode({ BOT_MODE: 'admin' }), 'admin');
});

test('menuItems berubah sesuai status bot dan menampilkan mode', () => {
  const stopped = createInitialState({ env: { BOT_MODE: 'private' } });
  const stoppedItems = menuItems(stopped);
  assert.deepEqual(
    stoppedItems.map((item) => item.id),
    ['start', 'number', 'mode', 'settings', 'logout', 'reset', 'logs', 'quit'],
  );
  assert.match(stoppedItems.find((item) => item.id === 'mode').label, /private/);

  const running = { ...stopped, status: 'connected' };
  const runningItems = menuItems(running);
  assert.deepEqual(
    runningItems.map((item) => item.id).slice(0, 3),
    ['stop', 'restart', 'number'],
  );
  assert.equal(selectedMenuItem({ ...stopped, menuIndex: 99 }).id, 'quit');
});
