import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TMP_DIR = fileURLToPath(new URL('../../tmp/', import.meta.url));

export async function prepareTmp(dir = TMP_DIR) {
  await mkdir(dir, { recursive: true });
  const entries = await readdir(dir);
  await Promise.all(
    entries.map((name) => rm(path.join(dir, name), { recursive: true, force: true })),
  );
}

export function tempPath(ext, dir = TMP_DIR) {
  return path.join(dir, `${randomUUID()}.${ext}`);
}

export async function removeTemp(file) {
  await rm(file, { force: true });
}
