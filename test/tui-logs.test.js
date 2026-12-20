import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLogEntry } from '../src/tui/logs.js';

test('formatLogEntry merangkum perintah tanpa isi pesan', () => {
  assert.equal(
    formatLogEntry({ command: 'ping', status: 'ok', durationMs: 12, chat: '628111@s.whatsapp.net' }),
    '/ping: ok (12 ms)',
  );
  assert.equal(
    formatLogEntry({ command: 'menu', status: 'error', durationMs: 3.6, text: 'rahasia' }),
    '/menu: error (4 ms)',
  );
  assert.equal(formatLogEntry({ command: 'ajaib!/../x', status: 'ok' }), 'Aktivitas bot');
});

test('formatLogEntry tidak pernah menampilkan kode pairing', () => {
  const entry = formatLogEntry(
    { status: 'pairing_code', code: 'ABCD-EFGH' },
    'Kode pairing: ABCD-EFGH',
  );
  assert.equal(entry, 'Kode pairing siap');
  assert.equal(entry.includes('ABCD'), false);
});

test('formatLogEntry memakai pesan tetap dan tidak membocorkan field lain', () => {
  assert.equal(
    formatLogEntry({
      status: 'connected',
      chat: '628111@s.whatsapp.net',
      text: 'isi pesan',
      url: 'https://contoh.com/a',
    }),
    'Terhubung ke WhatsApp',
  );
  assert.equal(
    formatLogEntry({ status: 'connection_error' }, '/root/rahasia/.env gagal'),
    'Gagal memulai koneksi WhatsApp',
  );
  assert.equal(formatLogEntry({ status: 'status_tak_dikenal' }), 'Status: status_tak_dikenal');
  assert.equal(formatLogEntry(null), 'Aktivitas bot');
});
