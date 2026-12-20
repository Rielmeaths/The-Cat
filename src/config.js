export const BOT_NAME = 'Bot Utilitas';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

function fail(message) {
  throw new Error(`Konfigurasi tidak valid: ${message}`);
}

function read(env, name) {
  const value = env[name];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function parseEnum(env, name, allowed, fallback) {
  const value = read(env, name);
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (!allowed.includes(normalized)) {
    fail(`${name} harus salah satu dari ${allowed.join(', ')}`);
  }
  return normalized;
}

function parseInteger(env, name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = read(env, name);
  if (value === undefined) return fallback;
  if (!/^-?\d+$/.test(value)) fail(`${name} harus bilangan bulat`);
  const parsed = Number(value);
  if (parsed < min || parsed > max) fail(`${name} harus antara ${min} dan ${max}`);
  return parsed;
}

function parseList(env, name) {
  const value = read(env, name);
  if (value === undefined) return [];
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function parsePrefix(env) {
  const value = read(env, 'PREFIX');
  if (value === undefined) return '/';
  if ([...value].length !== 1 || /\s/.test(value)) {
    fail('PREFIX harus satu karakter tanpa spasi');
  }
  return value;
}

function parseOwnerJids(env) {
  const jids = parseList(env, 'OWNER_JIDS');
  for (const jid of jids) {
    if (!/^[^@\s,]+@[^@\s,]+$/.test(jid)) fail('OWNER_JIDS berisi JID tidak valid');
  }
  return jids;
}

function isValidDomain(domain) {
  if (domain.length === 0 || domain.length > 253) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return labels.every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
}

function parseAllowedDomains(env) {
  const domains = parseList(env, 'ALLOWED_DOMAINS').map((d) => d.toLowerCase());
  for (const domain of domains) {
    if (!isValidDomain(domain)) fail('ALLOWED_DOMAINS berisi domain tidak valid');
  }
  return domains;
}

function parsePairingNumber(env) {
  const value = read(env, 'PAIRING_NUMBER');
  if (value === undefined) return '';
  if (!/^\d{6,15}$/.test(value)) fail('PAIRING_NUMBER harus angka dengan kode negara');
  return value;
}

export function loadConfig(env = process.env) {
  const stickerPack = read(env, 'STICKER_PACK') ?? BOT_NAME;
  const stickerAuthor = read(env, 'STICKER_AUTHOR') ?? 'Denia';
  return Object.freeze({
    botName: BOT_NAME,
    botMode: parseEnum(env, 'BOT_MODE', ['self', 'public', 'private'], 'self'),
    prefix: parsePrefix(env),
    ownerJids: Object.freeze(parseOwnerJids(env)),
    pairingNumber: parsePairingNumber(env),
    maxDownloadMb: parseInteger(env, 'MAX_DOWNLOAD_MB', 50),
    downloadTimeoutS: parseInteger(env, 'DOWNLOAD_TIMEOUT_S', 180),
    videoMaxHeight: parseInteger(env, 'VIDEO_MAX_HEIGHT', 720, { max: 720 }),
    stickerPack,
    stickerAuthor,
    allowedDomains: Object.freeze(parseAllowedDomains(env)),
    logLevel: parseEnum(env, 'LOG_LEVEL', LOG_LEVELS, 'info'),
  });
}
