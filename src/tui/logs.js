export const MAX_LOG_LINES = 200;

const SAFE_TOKEN = /^[a-z0-9_-]+$/i;

const STATUS_MESSAGES = {
  afk_db_error: 'Gagal membuka database AFK',
  connected: 'Terhubung ke WhatsApp',
  connection_error: 'Gagal memulai koneksi WhatsApp',
  pairing_code: 'Kode pairing siap',
  pairing_error: 'Gagal meminta kode pairing',
  reconnect: 'Koneksi terputus, menyambung ulang',
  router_error: 'Gagal memproses pesan',
  shutdown: 'Bot dihentikan',
  shutdown_error: 'Gagal menghentikan bot dengan rapi',
  startup_error: 'Gagal menyiapkan bot',
  status_error: 'Gagal melaporkan status bot',
  stopped: 'Sesi WhatsApp berhenti',
  tmp_error: 'Gagal menyiapkan folder sementara',
};

export function formatLogEntry(fields) {
  const data = fields && typeof fields === 'object' ? fields : {};
  if (typeof data.command === 'string') {
    if (!SAFE_TOKEN.test(data.command)) return 'Aktivitas bot';
    const status =
      typeof data.status === 'string' && SAFE_TOKEN.test(data.status) ? data.status : 'selesai';
    const duration = Number.isFinite(data.durationMs)
      ? ` (${Math.max(0, Math.round(data.durationMs))} ms)`
      : '';
    return `/${data.command}: ${status}${duration}`;
  }
  const status = typeof data.status === 'string' ? data.status : '';
  if (Object.hasOwn(STATUS_MESSAGES, status)) return STATUS_MESSAGES[status];
  const token = status.replace(/[^a-z0-9_-]/gi, '');
  return token ? `Status: ${token}` : 'Aktivitas bot';
}
