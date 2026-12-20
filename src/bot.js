import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { startConnection as defaultStartConnection } from './connection.js';
import { loadCommands } from './lib/registry.js';
import { prepareTmp as defaultPrepareTmp } from './lib/tmp.js';
import { createRouter } from './router.js';
import { createAfkService } from './services/afk.js';
import { AFK_DB_PATH, openAfkStore } from './store/afk.js';

async function openDefaultStore() {
  await mkdir(path.dirname(AFK_DB_PATH), { recursive: true });
  return openAfkStore();
}

export async function startBot({
  config,
  logger,
  onStatus = () => {},
  deps = {},
}) {
  const {
    prepareTmp = defaultPrepareTmp,
    openStore = openDefaultStore,
    startConnection = defaultStartConnection,
  } = deps;
  let store = null;
  let connection = null;
  let stopPromise = null;

  function reportStatus(event) {
    try {
      onStatus(event);
    } catch {
      logger.error({ status: 'status_error' }, 'Gagal melaporkan status bot');
    }
  }

  async function cleanup() {
    if (connection) {
      try {
        await connection.stop();
      } catch {
        logger.error({ status: 'shutdown_error' }, 'Gagal menghentikan koneksi');
      }
    }
    if (store) {
      try {
        store.close();
      } catch {
        logger.error({ status: 'shutdown_error' }, 'Gagal menutup database AFK');
      }
    }
  }

  function stop() {
    if (!stopPromise) stopPromise = cleanup();
    return stopPromise;
  }

  try {
    await prepareTmp();
  } catch {
    logger.error({ status: 'tmp_error' }, 'Gagal menyiapkan folder sementara');
    throw new Error('Gagal menyiapkan folder sementara');
  }

  try {
    store = await openStore();
  } catch {
    logger.error({ status: 'afk_db_error' }, 'Gagal membuka database AFK');
    throw new Error('Gagal membuka database AFK');
  }

  let router;
  try {
    const afk = createAfkService({ store });
    const commands = await loadCommands();
    router = createRouter({
      commands,
      config,
      logger,
      afk,
      resolveJid: (jid) => (connection ? connection.resolveJid(jid) : null),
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
  } catch {
    await cleanup();
    logger.error({ status: 'startup_error' }, 'Gagal menyiapkan bot');
    throw new Error('Gagal menyiapkan bot');
  }

  try {
    connection = await startConnection({
      config,
      logger,
      onStatus: reportStatus,
      onMessage: (event) => router.handleUpsert(event),
      onFatal: (message) => {
        stop().finally(() => {
          reportStatus({ state: 'fatal', message });
        });
      },
    });
  } catch (error) {
    await cleanup();
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Gagal memulai koneksi WhatsApp';
    logger.error({ status: 'connection_error' }, message);
    throw new Error(message);
  }

  return {
    stop,
    logout: () => connection.logout(),
  };
}
