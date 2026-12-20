import { chmod, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { loadConfig } from '../config.js';

export const ENV_PATH = fileURLToPath(new URL('../../.env', import.meta.url));

const KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const SAFE_VALUE = /^[A-Za-z0-9_./:@,+-]+$/;

async function readEnvText(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw new Error('Gagal membaca .env');
  }
}

function parseEnvText(text) {
  try {
    return { ...parseEnv(text) };
  } catch {
    throw new Error('Format .env tidak valid');
  }
}

function formatEnvValue(value) {
  if (typeof value !== 'string') throw new Error('Nilai harus berupa teks');
  if (/[\r\n\0]/.test(value)) throw new Error('Nilai tidak boleh berisi baris baru');
  if (value === '') return '';
  if (SAFE_VALUE.test(value)) return value;
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('"') && !value.includes('\\')) return `"${value}"`;
  throw new Error('Nilai tidak boleh berisi tanda kutip tunggal dan ganda sekaligus');
}

export async function readEnv(filePath = ENV_PATH) {
  return parseEnvText(await readEnvText(filePath));
}

export function updateEnvContent(content, key, value) {
  if (!KEY_PATTERN.test(key)) throw new Error('Nama variabel .env tidak valid');
  const formatted = formatEnvValue(value);
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content === '' ? [] : content.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  const pattern = new RegExp(`^(\\s*(?:export\\s+)?)${key}\\s*=`);
  let found = false;
  const updated = lines.map((line) => {
    const match = line.match(pattern);
    if (!match) return line;
    found = true;
    return `${match[1]}${key}=${formatted}`;
  });
  if (!found) updated.push(`${key}=${formatted}`);
  return `${updated.join(eol)}${eol}`;
}

export async function saveEnvValue(key, value, filePath = ENV_PATH) {
  const current = await readEnvText(filePath);
  const next = updateEnvContent(current, key, value);
  loadConfig(parseEnvText(next));
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(tempPath, next, { mode: 0o600 });
    await chmod(tempPath, 0o600);
    await rename(tempPath, filePath);
  } catch {
    await rm(tempPath, { force: true }).catch(() => {});
    throw new Error('Gagal menyimpan .env');
  }
}
