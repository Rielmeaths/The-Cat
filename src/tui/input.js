const SPECIAL_KEYS = {
  up: 'up',
  down: 'down',
  return: 'enter',
  enter: 'enter',
  escape: 'escape',
  backspace: 'backspace',
  pageup: 'pageup',
  pagedown: 'pagedown',
};

export function mapKeypress(str, key = {}) {
  if (key?.ctrl && key.name === 'c') return { name: 'ctrl-c' };
  if (key?.name && SPECIAL_KEYS[key.name]) return { name: SPECIAL_KEYS[key.name] };
  if (key?.ctrl || key?.meta) return null;
  if (typeof str !== 'string' || str.length === 0) return null;
  const cleaned = [...str]
    .filter((char) => {
      const code = char.codePointAt(0);
      return code >= 0x20 && code !== 0x7f && !(code >= 0x80 && code <= 0x9f);
    })
    .join('');
  return cleaned ? { name: 'text', char: cleaned } : null;
}

export function appendInput(input, char, { digitsOnly = false, maxLength = 200 } = {}) {
  if (digitsOnly) {
    if (!/^\d+$/.test(char)) return input;
    return (input + char).slice(0, maxLength);
  }
  const cleaned = [...String(char)]
    .filter((item) => {
      const code = item.codePointAt(0);
      return code >= 0x20 && code !== 0x7f && !(code >= 0x80 && code <= 0x9f);
    })
    .join('');
  return Array.from(input + cleaned).slice(0, maxLength).join('');
}

export function backspaceInput(input) {
  return Array.from(input).slice(0, -1).join('');
}
