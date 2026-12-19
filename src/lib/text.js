export function withPrefix(usage, prefix) {
  if (typeof usage !== 'string') return '';
  if (usage.startsWith('/')) return `${prefix}${usage.slice(1)}`;
  return usage;
}

export function avoidLeadingPrefix(text, prefix, botName) {
  const body = String(text ?? '');
  if (!body.startsWith(prefix)) return body;
  return `${botName}: ${body}`;
}
