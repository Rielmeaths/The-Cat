import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { readEnv, saveEnvValue, updateEnvContent } from '../src/services/env-file.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

async function withTempDir(fn) {
  const tmpRoot = path.join(projectRoot, 'tmp');
  await mkdir(tmpRoot, { recursive: true });
  const dir = await mkdtemp(path.join(tmpRoot, 'env-file-test-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('readEnv mengembalikan objek kosong bila .env belum ada', async () => {
  await withTempDir(async (dir) => {
    assert.deepEqual(await readEnv(path.join(dir, '.env')), {});
  });
});

test('readEnv membaca .env yang ada', async () => {
  await withTempDir(async (dir) => {
    const filePath = path.join(dir, '.env');
    await writeFile(filePath, 'BOT_MODE=private\nSTICKER_PACK="Bot Uji"\n ');
    assert.deepEqual(await readEnv(filePath), {
      BOT_MODE: 'private',
      STICKER_PACK: 'Bot Uji',
    });
  });
});

test('updateEnvContent mempertahankan komentar dan baris lain', () => {
  const content = '# komentar\nBOT_MODE=self\nPREFIX=/ # komentar lama\n';
  const result = updateEnvContent(content, 'BOT_MODE', 'private');
  assert.equal(result, '# komentar\nBOT_MODE=private\nPREFIX=/ # komentar lama\n');
});

test('updateEnvContent menambah key baru dan memperbarui duplikat', () => {
  assert.equal(updateEnvContent('PREFIX=!\n', 'OWNER_JIDS', '6281@s.whatsapp.net'), (
    'PREFIX=!\nOWNER_JIDS=6281@s.whatsapp.net\n'
  ));
  const withDuplicate = 'BOT_MODE=self\nBOT_MODE=public\n';
  assert.equal(updateEnvContent(withDuplicate, 'BOT_MODE', 'private'), (
    'BOT_MODE=private\nBOT_MODE=private\n'
  ));
});

test('nilai dengan spasi, pagar, atau kutip ditulis dengan quoting yang benar', () => {
  const values = [
    'Bot Utilitas',
    'Pack #1',
    "Denia's Bot",
    'tanpa-kutip',
    '',
  ];
  let content = '';
  for (const value of values) {
    content = updateEnvContent(content, 'STICKER_PACK', value);
    assert.equal(parseEnv(content).STICKER_PACK, value, JSON.stringify(value));
  }
  assert.throws(() => updateEnvContent('', 'STICKER_PACK', 'baris\nbaru'), /baris baru/);
  assert.throws(
    () => updateEnvContent('', 'STICKER_PACK', `kutip 'dan' "dua"`),
    /tanda kutip/,
  );
});

test('saveEnvValue menulis file dengan mode 600 dan memvalidasi lewat loadConfig', async () => {
  await withTempDir(async (dir) => {
    const filePath = path.join(dir, '.env');
    await writeFile(filePath, 'BOT_MODE=self\n');
    await saveEnvValue('STICKER_PACK', 'Bot Utilitas #1', filePath);
    const saved = await readFile(filePath, 'utf8');
    assert.equal(parseEnv(saved).STICKER_PACK, 'Bot Utilitas #1');
    assert.equal(parseEnv(saved).BOT_MODE, 'self');
    assert.equal((await stat(filePath)).mode & 0o777, 0o600);

    const before = await readFile(filePath, 'utf8');
    await assert.rejects(() => saveEnvValue('BOT_MODE', 'admin', filePath), /BOT_MODE/);
    assert.equal(await readFile(filePath, 'utf8'), before);
  });
});

test('saveEnvValue membuat .env baru bila belum ada', async () => {
  await withTempDir(async (dir) => {
    const filePath = path.join(dir, '.env');
    await saveEnvValue('PAIRING_NUMBER', '628123456789', filePath);
    assert.deepEqual(await readEnv(filePath), { PAIRING_NUMBER: '628123456789' });
  });
});
