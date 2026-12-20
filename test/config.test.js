import test from 'node:test';
import assert from 'node:assert/strict';
import { BOT_NAME, loadConfig } from '../src/config.js';

test('loadConfig memakai nilai bawaan sesuai PRD', () => {
  const config = loadConfig({});
  assert.equal(config.botName, BOT_NAME);
  assert.equal(config.botMode, 'self');
  assert.equal(config.prefix, '/');
  assert.deepEqual(config.ownerJids, []);
  assert.equal(config.pairingNumber, '');
  assert.equal(config.maxDownloadMb, 50);
  assert.equal(config.downloadTimeoutS, 180);
  assert.equal(config.videoMaxHeight, 720);
  assert.equal(config.stickerPack, 'Bot Utilitas');
  assert.equal(config.stickerAuthor, 'Denia');
  assert.deepEqual(config.allowedDomains, []);
  assert.equal(config.logLevel, 'info');
});

test('loadConfig membaca dan memvalidasi nilai env', () => {
  const config = loadConfig({
    BOT_MODE: 'PUBLIC',
    PREFIX: '!',
    OWNER_JIDS: '628111@s.whatsapp.net, 12345@lid',
    PAIRING_NUMBER: '628111222333',
    MAX_DOWNLOAD_MB: '25',
    DOWNLOAD_TIMEOUT_S: '90',
    VIDEO_MAX_HEIGHT: '480',
    STICKER_PACK: 'Pack Saya',
    STICKER_AUTHOR: 'Penulis',
    ALLOWED_DOMAINS: 'Youtube.com, youtu.be',
    LOG_LEVEL: 'debug',
  });
  assert.equal(config.botMode, 'public');
  assert.equal(config.prefix, '!');
  assert.deepEqual(config.ownerJids, ['628111@s.whatsapp.net', '12345@lid']);
  assert.equal(config.pairingNumber, '628111222333');
  assert.equal(config.maxDownloadMb, 25);
  assert.equal(config.downloadTimeoutS, 90);
  assert.equal(config.videoMaxHeight, 480);
  assert.equal(config.stickerPack, 'Pack Saya');
  assert.equal(config.stickerAuthor, 'Penulis');
  assert.deepEqual(config.allowedDomains, ['youtube.com', 'youtu.be']);
  assert.equal(config.logLevel, 'debug');
});

test('loadConfig menerima mode private', () => {
  assert.equal(loadConfig({ BOT_MODE: 'PRIVATE' }).botMode, 'private');
});

test('loadConfig menolak nilai tidak valid', () => {
  const invalid = [
    { BOT_MODE: 'admin' },
    { PREFIX: 'ab' },
    { OWNER_JIDS: 'bukan-jid' },
    { PAIRING_NUMBER: '+628111222333' },
    { PAIRING_NUMBER: '12' },
    { MAX_DOWNLOAD_MB: '0' },
    { MAX_DOWNLOAD_MB: 'abc' },
    { DOWNLOAD_TIMEOUT_S: '0' },
    { VIDEO_MAX_HEIGHT: '1080' },
    { VIDEO_MAX_HEIGHT: '0' },
    { ALLOWED_DOMAINS: 'https://youtube.com' },
    { ALLOWED_DOMAINS: 'youtube.com/path' },
    { LOG_LEVEL: 'verbose' },
  ];
  for (const env of invalid) {
    assert.throws(() => loadConfig(env), /Konfigurasi tidak valid/, JSON.stringify(env));
  }
});
