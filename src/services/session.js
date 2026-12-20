import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = fileURLToPath(new URL('../../data/', import.meta.url));
export const AUTH_DB_PATH = path.join(DATA_DIR, 'auth.db');

// Hanya file login Baileys; database AFK di data/bot.db tidak boleh ikut terhapus.
const AUTH_FILES = ['auth.db', 'auth.db-wal', 'auth.db-shm'];

export async function removeAuthFiles(dir = DATA_DIR) {
  let failed = false;
  for (const name of AUTH_FILES) {
    try {
      await rm(path.join(dir, name), { force: true });
    } catch {
      failed = true;
    }
  }
  if (failed) throw new Error('Gagal menghapus sesi login');
}
