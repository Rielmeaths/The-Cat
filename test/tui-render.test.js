import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTui } from '../src/tui/render.js';
import { createInitialState } from '../src/tui/state.js';

function frameLines(state, width = 60, height = 24) {
  return renderTui(state, width, height).split('\n');
}

function assertFits(lines, width, height) {
  assert.equal(lines.length <= height, true);
  for (const line of lines) assert.equal([...line].length <= width, true, JSON.stringify(line));
}

test('layar menu menampilkan status, mode, nomor, dan menu', () => {
  const state = createInitialState({
    env: { BOT_MODE: 'private', PAIRING_NUMBER: '628123456789' },
  });
  state.restartNeeded = true;
  const lines = frameLines(state);
  const frame = lines.join('\n');
  assert.match(frame, /Bot Utilitas/);
  assert.match(frame, /Status : Berhenti/);
  assert.match(frame, /Mode   : private/);
  assert.match(frame, /Nomor  : 628123456789/);
  assert.match(frame, /Perubahan tersimpan/);
  assert.match(frame, /> Mulai bot/);
  assert.match(frame, /Mode bot: private/);
  assert.match(frame, /Panah: pilih/);
  assertFits(lines, 60, 24);
});

test('layar menampilkan kode pairing dan menu bot berjalan', () => {
  const state = createInitialState({ env: { BOT_MODE: 'self' } });
  state.status = 'pairing';
  state.pairingCode = 'ABCD-EFGH';
  const frame = frameLines(state).join('\n');
  assert.match(frame, /Status : Menunggu kode pairing/);
  assert.match(frame, /Kode pairing: ABCD-EFGH/);
  assert.match(frame, /> Hentikan bot/);
  assert.match(frame, /Restart bot/);
  assert.doesNotMatch(frame, /> Mulai bot/);
});

test('layar mode menandai pilihan dan menampilkan penjelasan', () => {
  const state = createInitialState({ env: { BOT_MODE: 'self' } });
  state.screen = 'mode';
  state.modeIndex = 2;
  const frame = frameLines(state).join('\n');
  assert.match(frame, /> private/);
  assert.match(frame, /Hanya chat pribadi/);
  assert.match(frame, /Enter: pilih/);
});

test('layar pengaturan dan edit menampilkan nilai serta kesalahan', () => {
  const state = createInitialState({ env: { PREFIX: '!' } });
  state.screen = 'settings';
  let frame = frameLines(state).join('\n');
  assert.match(frame, /Owner JIDs/);
  assert.match(frame, /Prefix perintah/);
  assert.match(frame, /Level log/);

  state.screen = 'edit';
  state.editKey = 'PREFIX';
  state.input = 'ab';
  state.inputError = 'Prefix harus satu karakter tanpa spasi';
  frame = frameLines(state).join('\n');
  assert.match(frame, /Prefix perintah/);
  assert.match(frame, /> ab_/);
  assert.match(frame, /Prefix harus satu karakter/);
  assert.match(frame, /Enter: simpan/);
});

test('layar nomor memakai input angka dan petunjuk', () => {
  const state = createInitialState({ env: { PAIRING_NUMBER: '6281' } });
  state.screen = 'number';
  state.input = '62812';
  const frame = frameLines(state).join('\n');
  assert.match(frame, /Nomor saat ini: 6281/);
  assert.match(frame, /> 62812_/);
  assert.match(frame, /6-15 digit/);
});

test('layar log menggulir dan membersihkan karakter kontrol', () => {
  const state = createInitialState();
  state.screen = 'logs';
  const logs = Array.from({ length: 10 }, (_, index) => `log ${index + 1}`);
  logs[4] = '\x1b[31m merah';
  state.logs = logs;
  state.logScroll = 1;
  const lines = frameLines(state, 30, 15);
  const frame = lines.join('\n');
  assert.match(frame, /log 9/);
  assert.doesNotMatch(frame, /log 10/);
  assert.equal(frame.includes('\x1b'), false);
  assertFits(lines, 30, 15);
});

test('notifikasi panjang dibungkus dan layar pendek dipotong', () => {
  const state = createInitialState();
  state.notice = {
    kind: 'error',
    text: 'Pesan kesalahan yang cukup panjang untuk menguji pembungkusan baris pada terminal sempit.',
  };
  const lines = frameLines(state, 32, 12);
  const frame = lines.join('\n');
  assert.match(frame, /Error: Pesan kesalahan/);
  assert.match(frame, /sempit/);
  assertFits(lines, 32, 12);
});
