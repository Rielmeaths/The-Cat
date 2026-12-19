import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prepareTmp, removeTemp, TMP_DIR, tempPath } from '../src/lib/tmp.js';

test('tempPath membuat nama acak di folder tmp', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  const first = tempPath('webp');
  const second = tempPath('webp');
  assert.notEqual(first, second);
  assert.equal(path.dirname(first), path.resolve(TMP_DIR));
  assert.match(path.basename(first), /^[0-9a-f-]{36}\.webp$/);
});

test('prepareTmp membersihkan isi folder', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  const dir = await mkdtemp(path.join(TMP_DIR, 'prepare-'));
  try {
    await writeFile(path.join(dir, 'sisa.txt'), 'x');
    await prepareTmp(dir);
    assert.deepEqual(await readdir(dir), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('removeTemp mengabaikan file yang tidak ada', async () => {
  await assert.doesNotReject(removeTemp(path.join(TMP_DIR, 'tidak-ada.bin')));
});
