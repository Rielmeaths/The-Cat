import { MODES, SETTING_FIELDS, currentValue, fieldByKey } from './settings.js';
import { currentMode, menuItems, selectedMenuItem, statusLabel } from './state.js';

const MENU_HINTS = {
  start: 'Jalankan bot dengan pengaturan yang tersimpan.',
  stop: 'Hentikan bot; TUI tetap terbuka.',
  restart: 'Hentikan lalu jalankan ulang bot.',
  number: 'Nomor untuk pairing pertama; awali kode negara tanpa +.',
  mode: 'self: bot sendiri + owner; public: semua chat; private: hanya DM.',
  settings: 'Ubah batas unduhan, stiker, domain, dan lainnya.',
  logout: 'Putuskan perangkat dari WhatsApp lalu hapus sesi lokal.',
  reset: 'Hapus login lokal; tidak logout dari WhatsApp.',
  logs: 'Log terakhir disimpan di memori.',
  quit: 'Keluar dan hentikan bot bila sedang berjalan.',
};

const SCREEN_CONTROLS = {
  menu: 'Panah: pilih  Enter: buka  q: keluar',
  number: 'Enter: simpan  Esc: batal',
  edit: 'Enter: simpan  Esc: batal',
  mode: 'Panah: pilih  Enter: pilih  Esc: kembali',
  settings: 'Panah: pilih  Enter: ubah  Esc: kembali',
  logs: 'Panah: gulir  Esc: kembali',
  confirm: 'y: ya  n: batal',
};

function clean(value) {
  return String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ');
}

function clip(value, width) {
  if (width <= 0) return '';
  return Array.from(clean(value)).slice(0, width).join('');
}

function wrap(value, width) {
  if (width <= 0) return [];
  const words = clean(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    let rest = word;
    while (Array.from(rest).length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      lines.push(Array.from(rest).slice(0, width).join(''));
      rest = Array.from(rest).slice(width).join('');
    }
    if (!rest) continue;
    if (!current) current = rest;
    else if (Array.from(current).length + 1 + Array.from(rest).length <= width) {
      current += ` ${rest}`;
    } else {
      lines.push(current);
      current = rest;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function windowStart(length, selected, size) {
  if (size <= 0) return 0;
  const start = selected - Math.floor(size / 2);
  return Math.min(Math.max(0, start), Math.max(0, length - size));
}

function noticeLines(notice, width) {
  if (!notice || typeof notice.text !== 'string' || notice.text.trim() === '') return [];
  const prefix = notice.kind === 'error' ? 'Error: ' : 'Info: ';
  return wrap(prefix + notice.text, width);
}

function hintLines(state, width) {
  let hint = '';
  if (state.screen === 'menu') {
    const item = selectedMenuItem(state);
    hint = MENU_HINTS[item.id] ?? '';
    if (item.id === 'logout' && state.status !== 'connected') {
      hint = 'Logout hanya tersedia saat bot terhubung.';
    }
  } else if (state.screen === 'number') {
    hint = 'Masukkan 6-15 digit angka dengan kode negara, tanpa +.';
  } else if (state.screen === 'edit') {
    hint = fieldByKey(state.editKey)?.hint ?? '';
  } else if (state.screen === 'mode') {
    hint = 'self: bot sendiri + owner. public: semua chat. private: hanya chat pribadi.';
  } else if (state.screen === 'settings') {
    hint = 'Pilih pengaturan yang ingin diubah.';
  } else if (state.screen === 'logs') {
    hint = 'Panah atas/bawah untuk menggulir.';
  }
  return wrap(hint, width);
}

function footerLines(state, width) {
  if (state.busy) return wrap('Sedang memproses...', width);
  const lines = [...noticeLines(state.notice, width), ...hintLines(state, width)];
  lines.push(...wrap(SCREEN_CONTROLS[state.screen] ?? '', width));
  return lines;
}

function headerLines(state, width) {
  const lines = [
    'Bot Utilitas',
    clip(`Status : ${statusLabel(state.status, state.reconnectDelayMs)}`, width),
    clip(`Mode   : ${currentMode(state.env)}`, width),
    clip(`Nomor  : ${state.env.PAIRING_NUMBER || '(belum diisi)'}`, width),
  ];
  if (state.status === 'pairing') {
    lines.push(clip(`Kode pairing: ${state.pairingCode || 'menunggu...'}`, width));
    lines.push(
      ...wrap('Buka WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon.', width),
    );
  }
  if (state.restartNeeded) {
    lines.push(...wrap('Perubahan tersimpan. Restart bot untuk menerapkan.', width));
  }
  return lines;
}

function menuContent(state, limit) {
  const items = menuItems(state);
  const selected = Math.min(Math.max(0, state.menuIndex), items.length - 1);
  const start = windowStart(items.length, selected, limit);
  return items
    .slice(start, start + limit)
    .map((item, offset) => `${start + offset === selected ? '> ' : '  '}${item.label}`);
}

function modeContent(state, limit) {
  const selected = Math.min(Math.max(0, state.modeIndex), MODES.length - 1);
  const start = windowStart(MODES.length, selected, limit);
  return MODES.slice(start, start + limit).map(
    (mode, offset) =>
      `${start + offset === selected ? '> ' : '  '}${mode.value} - ${mode.description}`,
  );
}

function settingsContent(state, limit) {
  const selected = Math.min(Math.max(0, state.settingsIndex), SETTING_FIELDS.length - 1);
  const start = windowStart(SETTING_FIELDS.length, selected, limit);
  return SETTING_FIELDS.slice(start, start + limit).map((field, offset) => {
    const value = currentValue(state.env, field.key) || '(kosong)';
    return `${start + offset === selected ? '> ' : '  '}${field.label}: ${value}`;
  });
}

function numberContent(state, limit, width) {
  const lines = [
    'Ubah nomor HP',
    clip(`Nomor saat ini: ${state.env.PAIRING_NUMBER || '(belum diisi)'}`, width),
    clip('Nomor baru (kosongkan untuk menghapus):', width),
    clip(`> ${state.input}_`, width),
  ];
  if (state.inputError) lines.push(...wrap(`Error: ${state.inputError}`, width));
  return lines.slice(0, Math.max(limit, 1));
}

function editContent(state, limit, width) {
  const field = fieldByKey(state.editKey);
  const lines = [
    clip(field?.label ?? 'Pengaturan', width),
    clip(`Nilai saat ini: ${currentValue(state.env, state.editKey) || '(kosong)'}`, width),
    clip('Nilai baru (kosongkan untuk menghapus):', width),
    clip(`> ${state.input}_`, width),
  ];
  if (state.inputError) lines.push(...wrap(`Error: ${state.inputError}`, width));
  return lines.slice(0, Math.max(limit, 1));
}

function logsContent(state, limit) {
  if (state.logs.length === 0) return ['Belum ada log.'];
  const end = Math.max(0, state.logs.length - Math.max(0, state.logScroll));
  const start = Math.max(0, end - limit);
  return state.logs.slice(start, end);
}

function confirmContent(state, limit, width) {
  const message = state.confirm?.message ?? 'Lanjutkan?';
  const lines = ['Konfirmasi', '', ...wrap(message, width)];
  return lines.slice(0, Math.max(limit, 1));
}

function screenContent(state, limit, width) {
  switch (state.screen) {
    case 'number':
      return numberContent(state, limit, width);
    case 'mode':
      return modeContent(state, limit);
    case 'settings':
      return settingsContent(state, limit);
    case 'edit':
      return editContent(state, limit, width);
    case 'logs':
      return logsContent(state, limit);
    case 'confirm':
      return confirmContent(state, limit, width);
    default:
      return menuContent(state, limit);
  }
}

export function renderTui(state, width = 80, height = 24) {
  const safeWidth = Math.max(1, Math.floor(width));
  const safeHeight = Math.max(1, Math.floor(height));
  const header = headerLines(state, safeWidth);
  const footer = footerLines(state, safeWidth);
  const contentLimit = Math.max(0, safeHeight - header.length - footer.length - 2);
  const content = screenContent(state, contentLimit, safeWidth);
  const rule = '-'.repeat(safeWidth);
  const lines = [...header, rule, ...content, rule, ...footer];
  return lines
    .slice(0, safeHeight)
    .map((line) => clip(line, safeWidth))
    .join('\n');
}
