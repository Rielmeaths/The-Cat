import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import sticker from '../src/commands/sticker.js';
import { loadConfig } from '../src/config.js';
import { MediaTooLargeError } from '../src/services/media.js';
import { TMP_DIR } from '../src/lib/tmp.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function makeCtx(overrides = {}) {
  const replies = [];
  const ctx = {
    args: [],
    options: {},
    config: loadConfig({}),
    logger: { warn() {} },
    reply: async (text) => {
      replies.push(text);
    },
    getMedia: async () => null,
    sendSticker: async () => {},
    ...overrides,
  };
  return { ctx, replies };
}

test('tanpa media membalas format penggunaan', async () => {
  const { ctx, replies } = makeCtx();
  await sticker.run(ctx);
  assert.deepEqual(replies, ['Gunakan: /sticker [--crop] [--pack <teks>] [--author <teks>]']);
});

test('media terlalu besar dibalas dengan batas ukuran', async () => {
  const { ctx, replies } = makeCtx({
    getMedia: async () => {
      throw new MediaTooLargeError();
    },
  });
  await sticker.run(ctx);
  assert.deepEqual(replies, ['Media terlalu besar. Maksimal 16 MB.']);
});

test('stiker terkirim dan file sementara dibersihkan', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  let mediaPath;
  let sentPath;
  let sentBytes;
  const { ctx, replies } = makeCtx({
    getMedia: async ({ path }) => {
      mediaPath = path;
      await writeFile(path, PNG_1X1);
      return { path, kind: 'image', mimetype: 'image/png' };
    },
    sendSticker: async (path) => {
      sentPath = path;
      sentBytes = await readFile(path);
    },
  });

  await sticker.run(ctx);

  assert.equal(sentBytes.subarray(0, 4).toString(), 'RIFF');
  assert.equal(sentBytes.subarray(8, 12).toString(), 'WEBP');
  assert.deepEqual(replies, []);
  await assert.rejects(access(mediaPath));
  await assert.rejects(access(sentPath));
});

test('media rusak dibalas ringkas dan file sementara dibersihkan', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  let mediaPath;
  const { ctx, replies } = makeCtx({
    getMedia: async ({ path }) => {
      mediaPath = path;
      await writeFile(path, 'bukan media');
      return { path, kind: 'image', mimetype: 'image/png' };
    },
  });

  await sticker.run(ctx);

  assert.deepEqual(replies, ['Gagal membuat stiker dari media ini.']);
  await assert.rejects(access(mediaPath));
});
