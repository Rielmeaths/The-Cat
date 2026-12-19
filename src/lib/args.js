const OPTION_TYPES = new Set(['boolean', 'string', 'integer']);

export function tokenize(input) {
  const tokens = [];
  let current = '';
  let hasToken = false;
  let inQuote = false;

  for (const ch of input) {
    if (inQuote) {
      if (ch === '"') inQuote = false;
      else current += ch;
      continue;
    }
    if (ch === '"') {
      inQuote = true;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }
    current += ch;
    hasToken = true;
  }

  if (inQuote) return { tokens, error: 'tanda kutip tidak ditutup' };
  if (hasToken) tokens.push(current);
  return { tokens, error: null };
}

export function parseCommand(text, prefix) {
  if (typeof text !== 'string' || typeof prefix !== 'string' || prefix.length === 0) {
    return null;
  }
  if (!text.startsWith(prefix)) return null;
  const after = text.slice(prefix.length);
  const match = after.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return { name: match[1].toLowerCase(), body: match[2] ?? '' };
}

function parseValue(name, type, raw) {
  if (type === 'string') return { ok: true, value: raw };
  if (type === 'integer') {
    if (!/^-?\d+$/.test(raw)) {
      return { ok: false, error: `nilai --${name} harus bilangan bulat` };
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value)) {
      return { ok: false, error: `nilai --${name} di luar jangkauan` };
    }
    return { ok: true, value };
  }
  return { ok: false, error: `tipe opsi --${name} tidak didukung` };
}

function readOptionValue(tokens, index, name) {
  if (index + 1 >= tokens.length) {
    return { error: `opsi --${name} membutuhkan nilai` };
  }
  return { raw: tokens[index + 1], nextIndex: index + 1 };
}

export function parseArgs(tokens, schema = {}) {
  const aliases = new Map();
  for (const [name, def] of Object.entries(schema)) {
    if (!OPTION_TYPES.has(def.type)) {
      return { args: [], options: {}, error: `tipe opsi --${name} tidak didukung` };
    }
    if (def.alias) aliases.set(def.alias, name);
  }

  const args = [];
  const options = {};
  for (const [name, def] of Object.entries(schema)) {
    if (def.type === 'boolean') options[name] = false;
  }

  const applyValueOption = (name, def, raw) => {
    const parsed = parseValue(name, def.type, raw);
    if (!parsed.ok) return parsed.error;
    options[name] = parsed.value;
    return null;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    if (token === '--') {
      args.push(...tokens.slice(i + 1));
      break;
    }

    if (token.startsWith('--') && token.length > 2) {
      const eq = token.indexOf('=');
      const name = eq === -1 ? token.slice(2) : token.slice(2, eq);
      const inlineValue = eq === -1 ? undefined : token.slice(eq + 1);
      const def = schema[name];
      if (!def) return { args, options, error: `opsi tidak dikenal: --${name}` };
      if (def.type === 'boolean') {
        if (inlineValue !== undefined) {
          return { args, options, error: `opsi --${name} tidak menerima nilai` };
        }
        options[name] = true;
        continue;
      }
      if (inlineValue !== undefined) {
        const error = applyValueOption(name, def, inlineValue);
        if (error) return { args, options, error };
        continue;
      }
      const next = readOptionValue(tokens, i, name);
      if (next.error) return { args, options, error: next.error };
      i = next.nextIndex;
      const error = applyValueOption(name, def, next.raw);
      if (error) return { args, options, error };
      continue;
    }

    if (/^-[A-Za-z]/.test(token)) {
      const alias = token.slice(1);
      const name = aliases.get(alias);
      if (!name) return { args, options, error: `opsi tidak dikenal: -${alias}` };
      const def = schema[name];
      if (def.type === 'boolean') {
        options[name] = true;
        continue;
      }
      const next = readOptionValue(tokens, i, name);
      if (next.error) return { args, options, error: next.error };
      i = next.nextIndex;
      const error = applyValueOption(name, def, next.raw);
      if (error) return { args, options, error };
      continue;
    }

    args.push(token);
  }

  return { args, options, error: null };
}
