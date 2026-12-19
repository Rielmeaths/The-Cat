import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { removeTemp, TMP_DIR, tempPath } from '../src/lib/tmp.js';
import { MediaTooLargeError, saveStream } from '../src/services/media.js';

test('saveStream menulis stream ke file', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  const dest = tempPath('bin');
  try {
    const bytes = await saveStream(Readable.from([Buffer.from('abc')]), dest, { maxBytes: 10 });
    assert.equal(bytes, 3);
    assert.equal(await readFile(dest, 'utf8'), 'abc');
  } finally {
    await removeTemp(dest);
  }
});

test('saveStream menghentikan unduhan yang melebihi batas dan menghapus file', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  const dest = tempPath('bin');
  const stream = Readable.from([Buffer.alloc(6), Buffer.alloc(6)]);
  await assert.rejects(saveStream(stream, dest, { maxBytes: 10 }), MediaTooLargeError);
  await assert.rejects(access(dest));
});

test('saveStream menghentikan unduhan yang macet dan menghapus file', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  const dest = tempPath('bin');
  const stream = new Readable({ read() {} });
  await assert.rejects(
    saveStream(stream, dest, { maxBytes: 10, timeoutMs: 20 }),
    /batas waktu/,
  );
  await assert.rejects(access(dest));
});
