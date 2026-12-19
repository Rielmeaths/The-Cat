import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import pino from 'pino';
import { loadConfig } from './config.js';
import { startConnection } from './connection.js';
import { loadCommands } from './lib/registry.js';
import { prepareTmp } from './lib/tmp.js';
import { createRouter } from './router.js';
import { createAfkService } from './services/afk.js';
import { AFK_DB_PATH, openAfkStore } from './store/afk.js';

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const logger = pino({ level: config.logLevel, base: undefined });
  try {
    await prepareTmp();
  } catch {
    logger.error({ status: 'tmp_error' }, 'Gagal menyiapkan folder sementara');
    process.exit(1);
  }
  let afkStore;
  try {
    await mkdir(path.dirname(AFK_DB_PATH), { recursive: true });
    afkStore = openAfkStore();
  } catch {
    logger.error({ status: 'afk_db_error' }, 'Gagal membuka database AFK');
    process.exit(1);
  }
  const afk = createAfkService({ store: afkStore });
  const commands = await loadCommands();
  let connection = null;
  let shuttingDown = false;

  async function shutdown(code) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ status: 'shutdown' }, 'Menghentikan bot');
    try {
      if (connection) await connection.stop();
    } catch {
      logger.error({ status: 'shutdown_error' }, 'Gagal menghentikan koneksi');
    }
    try {
      afkStore?.close();
    } catch {
      logger.error({ status: 'shutdown_error' }, 'Gagal menutup database AFK');
    }
    process.exit(code);
  }

  const router = createRouter({
    commands,
    config,
    logger,
    afk,
    resolveJid: (jid) => {
      if (!connection) return null;
      return connection.resolveJid(jid);
    },
    sendText: (payload) => {
      if (!connection) throw new Error('Koneksi belum siap');
      return connection.sendText(payload);
    },
    sendSticker: (payload) => {
      if (!connection) throw new Error('Koneksi belum siap');
      return connection.sendSticker(payload);
    },
    downloadMedia: (payload) => {
      if (!connection) throw new Error('Koneksi belum siap');
      return connection.downloadMedia(payload);
    },
  });

  process.once('SIGINT', () => {
    shutdown(0);
  });
  process.once('SIGTERM', () => {
    shutdown(0);
  });

  try {
    connection = await startConnection({
      config,
      logger,
      onMessage: (event) => router.handleUpsert(event),
      onFatal: () => {
        shutdown(1);
      },
    });
  } catch (error) {
    logger.error({ status: 'connection_error' }, error.message);
    process.exit(1);
  }
}

main().catch(() => {
  console.error('Gagal menjalankan bot');
  process.exit(1);
});
