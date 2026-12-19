import { randomBytes } from 'node:crypto';
import { stat, writeFile } from 'node:fs/promises';
import { removeTemp, tempPath } from '../lib/tmp.js';
import { probeDuration, runFfmpeg, runProcess } from './ffmpeg.js';

export const MAX_STICKER_BYTES = 500 * 1024;
const MAX_ANIMATED_SECONDS = 8;
const IMAGE_QUALITIES = [80, 60, 40];
const ANIMATED_ATTEMPTS = [
  { fps: 15, quality: 75 },
  { fps: 12, quality: 60 },
  { fps: 10, quality: 45 },
  { fps: 8, quality: 30 },
];

export class StickerTooLargeError extends Error {
  constructor() {
    super('Stiker melebihi batas ukuran');
    this.name = 'StickerTooLargeError';
  }
}

function videoFilter({ crop, fps }) {
  const geometry = crop
    ? 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512'
    : 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0';
  return fps ? `fps=${fps},${geometry}` : geometry;
}

async function encode(inputPath, outputPath, { crop, animated, fps, quality }) {
  const args = ['-y', '-i', inputPath];
  if (animated) args.push('-t', String(MAX_ANIMATED_SECONDS));
  args.push(
    '-an',
    '-vf',
    videoFilter({ crop, fps: animated ? fps : null }),
    '-c:v',
    'libwebp',
    '-pix_fmt',
    'yuva420p',
    '-q:v',
    String(quality),
    '-compression_level',
    '4',
    '-loop',
    '0',
  );
  if (!animated) args.push('-frames:v', '1');
  args.push(outputPath);

  await runFfmpeg(args, { timeoutMs: animated ? 90_000 : 30_000 });
  const { size } = await stat(outputPath);
  return size;
}

export async function createSticker({ inputPath, outputPath, crop = false, animated = false }) {
  const duration = animated ? await probeDuration(inputPath).catch(() => null) : null;
  const attempts = animated
    ? ANIMATED_ATTEMPTS
    : IMAGE_QUALITIES.map((quality) => ({ fps: null, quality }));

  for (const attempt of attempts) {
    const bytes = await encode(inputPath, outputPath, { crop, animated, ...attempt });
    if (bytes <= MAX_STICKER_BYTES) {
      const truncated = duration !== null && duration > MAX_ANIMATED_SECONDS + 0.05;
      return { bytes, truncated };
    }
  }
  throw new StickerTooLargeError();
}

// Header TIFF satu entri: tag 0x5741 ("WA") berisi JSON, format yang dibaca WhatsApp.
const TIFF_HEADER = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
]);

export function buildExif(pack, author) {
  const json = Buffer.from(
    JSON.stringify({
      'sticker-pack-id': randomBytes(16).toString('hex'),
      'sticker-pack-name': String(pack),
      'sticker-pack-publisher': String(author),
    }),
    'utf8',
  );
  const header = Buffer.from(TIFF_HEADER);
  header.writeUInt32LE(json.length, 14);
  return Buffer.concat([header, json]);
}

export async function applyStickerMetadata({ inputPath, outputPath, pack, author }) {
  const exifPath = tempPath('exif');
  try {
    await writeFile(exifPath, buildExif(pack, author));
    await runProcess('webpmux', ['-set', 'exif', exifPath, inputPath, '-o', outputPath], {
      timeoutMs: 15_000,
    });
    return true;
  } catch {
    return false;
  } finally {
    await removeTemp(exifPath);
  }
}
