import test from 'node:test';
import assert from 'node:assert/strict';
import { MODES, SETTING_FIELDS, currentValue } from '../src/tui/settings.js';

test('pengaturan TUI mencakup semua variabel selain mode dan nomor', () => {
  assert.deepEqual(
    SETTING_FIELDS.map((field) => field.key),
    [
      'OWNER_JIDS',
      'PREFIX',
      'STICKER_PACK',
      'STICKER_AUTHOR',
      'MAX_DOWNLOAD_MB',
      'DOWNLOAD_TIMEOUT_S',
      'VIDEO_MAX_HEIGHT',
      'ALLOWED_DOMAINS',
      'LOG_LEVEL',
    ],
  );
  for (const field of SETTING_FIELDS) {
    assert.equal(typeof field.label, 'string');
    assert.equal(field.label.length > 0, true);
    assert.equal(typeof field.hint, 'string');
  }
});

test('MODES hanya berisi self, public, dan private', () => {
  assert.deepEqual(MODES.map((mode) => mode.value), ['self', 'public', 'private']);
  assert.equal(MODES.every((mode) => mode.description.length > 0), true);
});

test('currentValue memakai nilai env atau nilai bawaan', () => {
  assert.equal(currentValue({}, 'PREFIX'), '/');
  assert.equal(currentValue({}, 'STICKER_PACK'), 'Bot Utilitas');
  assert.equal(currentValue({}, 'MAX_DOWNLOAD_MB'), '50');
  assert.equal(currentValue({}, 'LOG_LEVEL'), 'info');
  assert.equal(currentValue({}, 'OWNER_JIDS'), '');
  assert.equal(currentValue({ PREFIX: '!' }, 'PREFIX'), '!');
  assert.equal(currentValue({ STICKER_PACK: '' }, 'STICKER_PACK'), 'Bot Utilitas');
});
