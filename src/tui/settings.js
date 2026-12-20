import { loadConfig } from '../config.js';

const DEFAULT_CONFIG = loadConfig({});

const DEFAULTS = {
  OWNER_JIDS: '',
  PREFIX: DEFAULT_CONFIG.prefix,
  STICKER_PACK: DEFAULT_CONFIG.stickerPack,
  STICKER_AUTHOR: DEFAULT_CONFIG.stickerAuthor,
  MAX_DOWNLOAD_MB: String(DEFAULT_CONFIG.maxDownloadMb),
  DOWNLOAD_TIMEOUT_S: String(DEFAULT_CONFIG.downloadTimeoutS),
  VIDEO_MAX_HEIGHT: String(DEFAULT_CONFIG.videoMaxHeight),
  ALLOWED_DOMAINS: '',
  LOG_LEVEL: DEFAULT_CONFIG.logLevel,
};

export const MODES = [
  {
    value: 'self',
    description: 'Hanya akun bot sendiri dan OWNER_JIDS.',
  },
  {
    value: 'public',
    description: 'Semua chat, termasuk grup.',
  },
  {
    value: 'private',
    description: 'Hanya chat pribadi; semua grup diabaikan.',
  },
];

export const SETTING_FIELDS = [
  {
    key: 'OWNER_JIDS',
    label: 'Owner JIDs',
    hint: 'Pisahkan dengan koma, format JID seperti 628xxx@s.whatsapp.net.',
  },
  {
    key: 'PREFIX',
    label: 'Prefix perintah',
    hint: 'Satu karakter tanpa spasi, misalnya / atau !.',
  },
  {
    key: 'STICKER_PACK',
    label: 'Nama pack stiker',
    hint: 'Nama pack yang tertanam di stiker.',
  },
  {
    key: 'STICKER_AUTHOR',
    label: 'Penulis stiker',
    hint: 'Nama penulis yang tertanam di stiker.',
  },
  {
    key: 'MAX_DOWNLOAD_MB',
    label: 'Batas unduhan (MB)',
    hint: 'Bilangan bulat lebih dari 0.',
  },
  {
    key: 'DOWNLOAD_TIMEOUT_S',
    label: 'Batas waktu unduh (detik)',
    hint: 'Bilangan bulat lebih dari 0.',
  },
  {
    key: 'VIDEO_MAX_HEIGHT',
    label: 'Tinggi video maksimal (px)',
    hint: 'Bilangan bulat 1 sampai 720.',
  },
  {
    key: 'ALLOWED_DOMAINS',
    label: 'Domain diizinkan',
    hint: 'Pisahkan dengan koma, tanpa https:// dan tanpa path.',
  },
  {
    key: 'LOG_LEVEL',
    label: 'Level log',
    hint: 'fatal, error, warn, info, debug, trace, atau silent.',
  },
];

export function fieldByKey(key) {
  return SETTING_FIELDS.find((field) => field.key === key) ?? null;
}

export function currentValue(env, key) {
  const value = env && typeof env === 'object' ? env[key] : undefined;
  if (typeof value === 'string' && value.trim() !== '') return value;
  return DEFAULTS[key] ?? '';
}
