import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function loadCommands(dirUrl = new URL('../commands/', import.meta.url)) {
  const dir = fileURLToPath(dirUrl);
  const entries = await readdir(dir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => entry.name)
    .sort();
  const commands = [];
  for (const file of files) {
    const module = await import(pathToFileURL(path.join(dir, file)).href);
    if (!module.default) throw new Error(`Perintah tanpa default export: ${file}`);
    commands.push(module.default);
  }
  return commands;
}

export function buildRegistry(commands) {
  const byName = new Map();
  const list = [];
  for (const command of commands) {
    if (!command || typeof command.name !== 'string' || command.name.length === 0) {
      throw new Error('Perintah tanpa nama');
    }
    if (typeof command.run !== 'function') {
      throw new Error(`Perintah ${command.name} tanpa fungsi run`);
    }
    const entry = {
      ...command,
      name: command.name.toLowerCase(),
      aliases: (command.aliases ?? []).map((alias) => alias.toLowerCase()),
    };
    for (const key of [entry.name, ...entry.aliases]) {
      if (byName.has(key)) throw new Error(`Nama atau alias perintah ganda: ${key}`);
      byName.set(key, entry);
    }
    list.push(entry);
  }
  list.sort((a, b) => a.name.localeCompare(b.name));
  return { byName, list };
}
