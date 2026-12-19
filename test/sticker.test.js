import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { TMP_DIR } from '../src/lib/tmp.js';
import { runFfmpeg, runProcess } from '../src/services/ffmpeg.js';
import {
  applyStickerMetadata,
  buildExif,
  createSticker,
  MAX_STICKER_BYTES,
} from '../src/services/sticker.js';

const ffmpegReady = spawnSync('ffmpeg', ['-version']).status === 0;
const webpmuxReady = spawnSync('webpmux', ['-version']).status === 0;

async function withDir(run) {
  await mkdir(TMP_DIR, { recursive: true });
  const dir = await mkdtemp(path.join(TMP_DIR, 'sticker-test-'));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function parseExif(buffer) {
  assert.equal(buffer.toString('latin1', 0, 2), 'II');
  assert.equal(buffer.readUInt16LE(2), 42);
  const ifd = buffer.readUInt32LE(4);
  assert.equal(buffer.readUInt16LE(ifd), 1);
  const entry = ifd + 2;
  assert.equal(buffer.readUInt16LE(entry), 0x5741);
  assert.equal(buffer.readUInt16LE(entry + 2), 7);
  const count = buffer.readUInt32LE(entry + 4);
  const offset = buffer.readUInt32LE(entry + 8);
  assert.equal(offset, 22);
  return JSON.parse(buffer.toString('utf8', offset, offset + count));
}

test('buildExif menyimpan pack dan author di tag WA', () => {
  const parsed = parseExif(buildExif('Pack & Co', '<Denia>'));
  assert.equal(parsed['sticker-pack-name'], 'Pack & Co');
  assert.equal(parsed['sticker-pack-publisher'], '<Denia>');
  assert.match(parsed['sticker-pack-id'], /^[0-9a-f]{32}$/);
});

test('gambar diubah menjadi stiker webp 512x512', { skip: !ffmpegReady }, async () => {
  await withDir(async (dir) => {
    const input = path.join(dir, 'input.png');
    const output = path.join(dir, 'output.webp');
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=red:s=640x360',
      '-frames:v',
      '1',
      input,
    ]);

    const result = await createSticker({ inputPath: input, outputPath: output });
    const { size } = await stat(output);
    assert.equal(result.bytes, size);
    assert.equal(result.truncated, false);
    assert.ok(size <= MAX_STICKER_BYTES);

    const { stdout } = await runProcess('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      output,
    ]);
    assert.equal(stdout.trim(), '512,512');
  });
});

test('video lebih dari 8 detik dipotong menjadi stiker animasi', { skip: !ffmpegReady }, async () => {
  await withDir(async (dir) => {
    const input = path.join(dir, 'input.mp4');
    const output = path.join(dir, 'output.webp');
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=320x240:rate=10',
      '-t',
      '9',
      '-pix_fmt',
      'yuv420p',
      input,
    ]);

    const result = await createSticker({ inputPath: input, outputPath: output, animated: true });
    assert.equal(result.truncated, true);
    assert.ok(result.bytes <= MAX_STICKER_BYTES);
  });
});

test('metadata pack dan author terpasang lewat webpmux', {
  skip: !ffmpegReady || !webpmuxReady,
}, async () => {
  await withDir(async (dir) => {
    const input = path.join(dir, 'input.png');
    const sticker = path.join(dir, 'sticker.webp');
    const output = path.join(dir, 'output.webp');
    const exif = path.join(dir, 'output.exif');
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=green:s=512x512',
      '-frames:v',
      '1',
      input,
    ]);
    await createSticker({ inputPath: input, outputPath: sticker });

    const applied = await applyStickerMetadata({
      inputPath: sticker,
      outputPath: output,
      pack: 'Pack Tes',
      author: 'Denia',
    });
    assert.equal(applied, true);

    await runProcess('webpmux', ['-get', 'exif', output, '-o', exif]);
    const parsed = parseExif(await readFile(exif));
    assert.equal(parsed['sticker-pack-name'], 'Pack Tes');
    assert.equal(parsed['sticker-pack-publisher'], 'Denia');
  });
});
