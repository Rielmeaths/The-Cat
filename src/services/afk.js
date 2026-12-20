export const DEFAULT_AFK_THROTTLE_MS = 60_000;

export function formatDuration(ms, withSeconds = false) {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  if (!withSeconds && totalSeconds < 60) return 'kurang dari 1 menit';
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (days > 0) parts.push(`${days} hari`);
  if (hours > 0) parts.push(`${hours} jam`);
  if (minutes > 0) parts.push(`${minutes} menit`);
  if (withSeconds && seconds > 0) parts.push(`${seconds} detik`);
  if (parts.length === 0) return withSeconds ? 'kurang dari 1 detik' : 'kurang dari 1 menit';
  return parts.join(' ');
}

export function formatAfkNotice(record) {
  return record.reason
    ? `Jangan ganggu dia! Dia sedang AFK dengan alasan ${record.reason}.`
    : 'Jangan ganggu dia! Dia sedang AFK.';
}

export function formatWelcomeBack(ms, reason) {
  const suffix = reason ? ` dengan alasan ${reason}` : '';
  return `Selamat datang kembali! Anda telah AFK selama ${formatDuration(ms, true)}${suffix}.`;
}

export function createAfkService({ store, throttleMs = DEFAULT_AFK_THROTTLE_MS }) {
  const notifiedAt = new Map();

  function key(userId, chat) {
    return `${userId}\0${chat}`;
  }

  function prune(now) {
    for (const [entry, at] of notifiedAt) {
      if (now - at >= throttleMs) notifiedAt.delete(entry);
    }
  }

  return {
    get(userId) {
      return store.get(userId);
    },
    set(userId, reason, now) {
      const record = { userId, startedAt: now, reason };
      store.set(record);
      return record;
    },
    clear(userId) {
      const record = store.get(userId);
      if (record) store.remove(userId);
      return record;
    },
    shouldNotify(userId, chat, now) {
      prune(now);
      return !notifiedAt.has(key(userId, chat));
    },
    markNotified(userId, chat, now) {
      notifiedAt.set(key(userId, chat), now);
    },
    unmarkNotified(userId, chat) {
      notifiedAt.delete(key(userId, chat));
    },
  };
}
