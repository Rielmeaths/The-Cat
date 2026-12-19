import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, {
  downloadMediaMessage,
  makeCacheableSignalKeyStore,
  useSqliteAuthState,
} from 'baileys';
import pino from 'pino';
import { reconnectDelay } from './lib/backoff.js';
import { createOutgoingLimiter } from './lib/outgoing.js';
import { saveStream } from './services/media.js';

const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));
const AUTH_DB = path.join(DATA_DIR, 'auth.db');

const FATAL_MESSAGES = {
  401: 'Sesi WhatsApp berakhir (logout). Bot berhenti; pasang ulang sesi.',
  403: 'Sesi ditolak oleh WhatsApp. Bot berhenti.',
  411: 'Sesi tidak valid (multidevice mismatch). Bot berhenti.',
  440: 'Sesi digantikan perangkat lain. Bot berhenti.',
};

export async function startConnection({ config, logger, onMessage, onFatal }) {
  try {
    await mkdir(DATA_DIR, { recursive: true });
  } catch {
    throw new Error('Gagal menyiapkan folder sesi');
  }

  let auth;
  try {
    auth = await useSqliteAuthState({ dbPath: AUTH_DB, driver: 'node:sqlite' });
  } catch {
    throw new Error('Gagal membuka penyimpanan sesi');
  }

  if (!auth.state.creds.registered && !config.pairingNumber) {
    auth.close();
    throw new Error('PAIRING_NUMBER wajib diisi untuk pairing pertama');
  }

  const baileysLogger = pino({ level: 'silent' });
  const limitSend = createOutgoingLimiter();
  let currentSock = null;
  let stopped = false;
  let resourcesClosed = false;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let fatalHandled = false;

  function closeResources() {
    if (resourcesClosed) return;
    resourcesClosed = true;
    auth.close();
  }

  function failPermanently(statusCode) {
    if (fatalHandled) return;
    fatalHandled = true;
    stopped = true;
    logger.error(
      { status: 'stopped' },
      FATAL_MESSAGES[statusCode] ?? 'Sesi WhatsApp tidak dapat dilanjutkan. Bot berhenti.',
    );
    if (onFatal) onFatal(statusCode);
  }

  function requestPairing(sock) {
    sock
      .requestPairingCode(config.pairingNumber)
      .then((code) => {
        logger.info({ status: 'pairing_code' }, `Kode pairing: ${code}`);
      })
      .catch(() => {
        logger.error({ status: 'pairing_error' }, 'Gagal meminta kode pairing');
      });
  }

  function handleClose(sock, lastDisconnect) {
    if (currentSock === sock) currentSock = null;
    if (stopped) return;
    const statusCode = lastDisconnect?.error?.output?.statusCode;
    const attempt = reconnectAttempt + 1;
    const delay = reconnectDelay(statusCode, attempt);
    if (delay === null) {
      failPermanently(statusCode);
      return;
    }
    reconnectAttempt = delay === 0 ? 0 : attempt;
    logger.warn({ status: 'reconnect', delayMs: delay }, 'Koneksi terputus, mencoba lagi');
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      createSocket();
    }, delay);
  }

  function attachHandlers(sock) {
    let pairingRequested = false;
    sock.ev.on('creds.update', auth.saveCreds);
    sock.ev.on('messages.upsert', (event) => {
      Promise.resolve(onMessage(event)).catch(() => {
        logger.error({ status: 'message_error' }, 'Gagal memproses pesan');
      });
    });
    sock.ev.on('connection.update', (update) => {
      if (stopped) return;
      if (update.qr && !auth.state.creds.registered && !pairingRequested) {
        pairingRequested = true;
        requestPairing(sock);
      }
      if (update.connection === 'open') {
        reconnectAttempt = 0;
        logger.info({ status: 'connected' }, 'Terhubung ke WhatsApp');
      }
      if (update.connection === 'close') {
        handleClose(sock, update.lastDisconnect);
      }
    });
  }

  function createSocket() {
    if (stopped) return;
    const sock = makeWASocket({
      auth: {
        creds: auth.state.creds,
        keys: makeCacheableSignalKeyStore(auth.state.keys, baileysLogger),
      },
      logger: baileysLogger,
    });
    currentSock = sock;
    attachHandlers(sock);
  }

  async function sendText({ chat, text, quoted }) {
    return limitSend(() => {
      if (!currentSock) throw new Error('Koneksi belum siap');
      return currentSock.sendMessage(chat, { text }, quoted ? { quoted } : undefined);
    });
  }

  async function sendSticker({ chat, path: filePath, quoted }) {
    return limitSend(() => {
      if (!currentSock) throw new Error('Koneksi belum siap');
      return currentSock.sendMessage(
        chat,
        { sticker: { url: filePath } },
        quoted ? { quoted } : undefined,
      );
    });
  }

  async function downloadMedia({ message, path: destPath, maxBytes }) {
    if (!currentSock) throw new Error('Koneksi belum siap');
    const stream = await downloadMediaMessage(message, 'stream', {});
    await saveStream(stream, destPath, { maxBytes });
  }

  async function resolveJid(jid) {
    if (!currentSock || typeof jid !== 'string' || !jid.endsWith('@lid')) return null;
    try {
      return await currentSock.signalRepository.lidMapping.getPNForLID(jid);
    } catch {
      return null;
    }
  }

  async function stop() {
    stopped = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    const sock = currentSock;
    currentSock = null;
    if (sock) {
      try {
        await sock.destroy();
      } catch {
        logger.warn({ status: 'socket_close_error' }, 'Gagal menutup soket');
      }
    }
    closeResources();
  }

  createSocket();
  return { sendText, sendSticker, downloadMedia, resolveJid, stop };
}
