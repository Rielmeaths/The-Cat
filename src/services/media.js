import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { removeTemp } from '../lib/tmp.js';

const DOWNLOAD_TIMEOUT_MS = 60_000;

export class MediaTooLargeError extends Error {
  constructor() {
    super('Media terlalu besar');
    this.name = 'MediaTooLargeError';
  }
}

export async function saveStream(stream, destPath, { maxBytes, timeoutMs = DOWNLOAD_TIMEOUT_MS }) {
  let bytes = 0;
  const timer = setTimeout(() => stream.destroy(new Error('unduhan melewati batas waktu')), timeoutMs);
  try {
    await pipeline(
      async function* limitSize() {
        for await (const chunk of stream) {
          bytes += chunk.length;
          if (bytes > maxBytes) throw new MediaTooLargeError();
          yield chunk;
        }
      },
      createWriteStream(destPath),
    );
    return bytes;
  } catch (error) {
    await removeTemp(destPath);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
