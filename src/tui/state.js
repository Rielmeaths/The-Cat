const STATUS_LABELS = {
  stopped: 'Berhenti',
  starting: 'Memulai...',
  connecting: 'Menghubungkan...',
  pairing: 'Menunggu kode pairing',
  pairing_error: 'Gagal meminta kode pairing',
  connected: 'Terhubung',
  reconnecting: 'Menyambung ulang',
  stopping: 'Menghentikan...',
  error: 'Gagal',
};

const RUNNING_STATUSES = new Set([
  'connecting',
  'pairing',
  'pairing_error',
  'connected',
  'reconnecting',
]);

export function createInitialState({ env = {}, initialNotice = null } = {}) {
  return {
    screen: 'menu',
    menuIndex: 0,
    status: 'stopped',
    pairingCode: null,
    reconnectDelayMs: null,
    busy: false,
    restartNeeded: false,
    notice: initialNotice,
    env: { ...env },
    logs: [],
    logScroll: 0,
    modeIndex: 0,
    settingsIndex: 0,
    editKey: null,
    input: '',
    inputError: '',
    confirm: null,
  };
}

export function statusLabel(status, reconnectDelayMs = null) {
  if (status === 'reconnecting' && Number.isFinite(reconnectDelayMs) && reconnectDelayMs > 0) {
    return `Menyambung ulang (${Math.ceil(reconnectDelayMs / 1000)} dtk)`;
  }
  return STATUS_LABELS[status] ?? status;
}

export function currentMode(env) {
  const value = env && typeof env.BOT_MODE === 'string' ? env.BOT_MODE.trim().toLowerCase() : '';
  return value || 'self';
}

export function menuItems(state) {
  const items = [];
  if (RUNNING_STATUSES.has(state.status)) {
    items.push({ id: 'stop', label: 'Hentikan bot' });
    items.push({ id: 'restart', label: 'Restart bot' });
  } else {
    items.push({ id: 'start', label: 'Mulai bot' });
  }
  items.push(
    { id: 'number', label: 'Ubah nomor HP' },
    { id: 'mode', label: `Mode bot: ${currentMode(state.env)}` },
    { id: 'settings', label: 'Pengaturan lain' },
    { id: 'logout', label: 'Logout WhatsApp' },
    { id: 'reset', label: 'Reset sesi lokal' },
    { id: 'logs', label: 'Lihat log' },
    { id: 'quit', label: 'Keluar' },
  );
  return items;
}

export function selectedMenuItem(state) {
  const items = menuItems(state);
  return items[Math.min(Math.max(0, state.menuIndex), items.length - 1)];
}
