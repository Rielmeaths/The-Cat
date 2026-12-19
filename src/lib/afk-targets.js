import { extractMessageContent } from 'baileys';

export function findAfkTargets(message) {
  const content = extractMessageContent(message);
  if (!content) return [];
  let contextInfo = null;
  for (const value of Object.values(content)) {
    if (value && typeof value === 'object' && value.contextInfo) {
      contextInfo = value.contextInfo;
      break;
    }
  }
  if (!contextInfo) return [];
  const targets = [];
  if (Array.isArray(contextInfo.mentionedJid)) targets.push(...contextInfo.mentionedJid);
  if (contextInfo.quotedMessage && typeof contextInfo.participant === 'string') {
    targets.push(contextInfo.participant);
  }
  return targets.filter((jid) => typeof jid === 'string' && jid.length > 0);
}
