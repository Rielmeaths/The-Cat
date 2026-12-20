import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeAuthFiles } from '../src/services/session.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

async function withTempDir(fn) {
  const tmpRoot = path.join(projectRoot, 'tmp');
  await mkdir(tmpRoot, { recursive: true });
  const dir = await mkdtemp(path.join(tmpRoot, 'session-test-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('removeAuthFiles hanya menghapus file sesi WhatsApp', async () => {
  await withTempDir(async (dir) => {
    for (const name of ['auth.db', 'auth.db-wal', 'auth.db-shm', 'bot.db', 'catatan.txt']) {
      await writeFile(path.join(dir, name), name);
    }
    await removeAuthFiles(dir);
    assert.deepEqual((await readdir(dir)).sort(), ['bot.db', 'catatan.txt']);
    assert.equal(await readFile(path.join(dir, 'bot.db'), 'utf8'), 'bot.db');
  });
});

test('removeAuthFiles tidak gagal bila file sesi belum ada', async () => {
  await withTempDir(async (dir) => {
    await removeAuthFiles(dir);
    assert.deepEqual(await readdir(dir), []);
  });
});
