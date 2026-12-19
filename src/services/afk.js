export const DEFAULT_AFK_THROTTLE_MS = 60_000;

export function formatDuration(ms, withSeconds = false) {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  if (withSeconds && totalSeconds < 60) return `${totalSeconds} detik`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 1) return 'kurang dari 1 menit';
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const seconds = totalSeconds % 60;
  const suffix = withSeconds && seconds > 0 ? ` ${seconds} detik` : '';
  if (days > 0) return (hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`) + suffix;
  if (hours > 0) return (minutes > 0 ? `${hours} jam ${minutes} menit` : `${hours} jam`) + suffix;
  return `${minutes} menit${suffix}`;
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
  };
}
