import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAfkService,
  formatAfkNotice,
  formatDuration,
  formatWelcomeBack,
} from '../src/services/afk.js';
import { openAfkStore } from '../src/store/afk.js';

const USER = '628111@s.whatsapp.net';
const CHAT_A = '12345@g.us';
const CHAT_B = '67890@g.us';

test('formatDuration menulis durasi relatif dalam bahasa Indonesia', () => {
  assert.equal(formatDuration(0), 'kurang dari 1 menit');
  assert.equal(formatDuration(59_999), 'kurang dari 1 menit');
  assert.equal(formatDuration(60_000), '1 menit');
  assert.equal(formatDuration(59 * 60_000), '59 menit');
  assert.equal(formatDuration(60 * 60_000), '1 jam');
  assert.equal(formatDuration(125 * 60_000), '2 jam 5 menit');
  assert.equal(formatDuration(45_000, true), '45 detik');
  assert.equal(formatDuration(0, true), 'kurang dari 1 detik');
  assert.equal(formatDuration(999, true), 'kurang dari 1 detik');
  assert.equal(formatDuration(1_000, true), '1 detik');
  assert.equal(formatDuration(125_000, true), '2 menit 5 detik');
  assert.equal(formatDuration(125 * 60_000, true), '2 jam 5 menit');
  assert.equal(formatDuration(125 * 60_000 + 7_000, true), '2 jam 5 menit 7 detik');
  assert.equal(formatDuration(24 * 60 * 60_000), '1 hari');
  assert.equal(formatDuration(24 * 60 * 60_000 + 30 * 60_000, true), '1 hari 30 menit');
  assert.equal(
    formatDuration(24 * 60 * 60_000 + 30 * 60_000 + 5_000, true),
    '1 hari 30 menit 5 detik',
  );
  assert.equal(formatDuration(25 * 60 * 60_000), '1 hari 1 jam');
  assert.equal(formatDuration(50 * 60 * 60_000), '2 hari 2 jam');
});

test('formatAfkNotice dan formatWelcomeBack menyebut durasi dan alasan', () => {
  assert.equal(
    formatAfkNotice({ userId: USER, startedAt: 0, reason: 'rapat' }),
    'Jangan ganggu dia! Dia sedang AFK dengan alasan rapat.',
  );
  assert.equal(
    formatAfkNotice({ userId: USER, startedAt: 0, reason: '' }),
    'Jangan ganggu dia! Dia sedang AFK.',
  );
  assert.equal(
    formatWelcomeBack(125 * 60_000 + 5_000, 'rapat'),
    'Selamat datang kembali! Anda telah AFK selama 2 jam 5 menit 5 detik dengan alasan rapat.',
  );
  assert.equal(
    formatWelcomeBack(120_000, ''),
    'Selamat datang kembali! Anda telah AFK selama 2 menit.',
  );
  assert.equal(
    formatWelcomeBack(24 * 60 * 60_000 + 30 * 60_000 + 5_000, 'rapat'),
    'Selamat datang kembali! Anda telah AFK selama 1 hari 30 menit 5 detik dengan alasan rapat.',
  );
});

test('service AFK menyimpan, mengambil, dan mencabut status', () => {
  const store = openAfkStore(':memory:');
  try {
    const afk = createAfkService({ store });
    assert.equal(afk.get(USER), null);

    const record = afk.set(USER, 'istirahat', 1000);
    assert.deepEqual(record, { userId: USER, startedAt: 1000, reason: 'istirahat' });
    assert.deepEqual(afk.get(USER), record);

    const cleared = afk.clear(USER);
    assert.deepEqual(cleared, record);
    assert.equal(afk.get(USER), null);
    assert.equal(afk.clear(USER), null);
  } finally {
    store.close();
  }
});

test('throttle AFK berlaku per orang AFK per chat selama 60 detik', () => {
  const store = openAfkStore(':memory:');
  try {
    const afk = createAfkService({ store });
    const start = 10_000_000;

    assert.equal(afk.shouldNotify(USER, CHAT_A, start), true);
    afk.markNotified(USER, CHAT_A, start);
    assert.equal(afk.shouldNotify(USER, CHAT_A, start), false);
    afk.unmarkNotified(USER, CHAT_A);
    assert.equal(afk.shouldNotify(USER, CHAT_A, start), true);
    afk.markNotified(USER, CHAT_A, start);
    assert.equal(afk.shouldNotify(USER, CHAT_A, start + 59_999), false);
    assert.equal(afk.shouldNotify(USER, CHAT_B, start + 59_999), true);
    assert.equal(afk.shouldNotify('628222@s.whatsapp.net', CHAT_A, start + 59_999), true);
    assert.equal(afk.shouldNotify(USER, CHAT_A, start + 60_000), true);
  } finally {
    store.close();
  }
});
