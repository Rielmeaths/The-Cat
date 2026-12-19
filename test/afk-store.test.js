import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { TMP_DIR } from '../src/lib/tmp.js';
import { openAfkStore } from '../src/store/afk.js';

test('store AFK menyimpan, mengubah, menghapus, dan bertahan setelah dibuka ulang', async () => {
  await mkdir(TMP_DIR, { recursive: true });
  const dir = await mkdtemp(path.join(TMP_DIR, 'afk-store-'));
  const dbPath = path.join(dir, 'bot.db');
  try {
    let store = openAfkStore(dbPath);
    store.set({ userId: '628111@s.whatsapp.net', startedAt: 1000, reason: 'istirahat' });
    assert.deepEqual(store.get('628111@s.whatsapp.net'), {
      userId: '628111@s.whatsapp.net',
      startedAt: 1000,
      reason: 'istirahat',
    });

    store.set({ userId: '628111@s.whatsapp.net', startedAt: 2000, reason: '' });
    store.close();

    store = openAfkStore(dbPath);
    assert.deepEqual(store.get('628111@s.whatsapp.net'), {
      userId: '628111@s.whatsapp.net',
      startedAt: 2000,
      reason: '',
    });

    store.remove('628111@s.whatsapp.net');
    assert.equal(store.get('628111@s.whatsapp.net'), null);
    store.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
