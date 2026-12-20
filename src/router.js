import {
  extractMessageContent,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  jidNormalizedUser,
} from 'baileys';
import { parseArgs, parseCommand, tokenize } from './lib/args.js';
import { findAfkTargets } from './lib/afk-targets.js';
import { findMedia } from './lib/media-message.js';
import { buildRegistry } from './lib/registry.js';
import { createSentIds } from './lib/sent-ids.js';
import { avoidLeadingPrefix, withPrefix } from './lib/text.js';
import { formatAfkNotice, formatWelcomeBack } from './services/afk.js';

const DEFAULT_COOLDOWN_MS = 3000;
const DEFAULT_MAX_MESSAGE_AGE_MS = 120_000;

function normalizeJid(jid) {
  try {
    return jidNormalizedUser(jid);
  } catch {
    return jid;
  }
}

function timestampToMs(value) {
  if (value === null || value === undefined) return null;
  let seconds;
  if (typeof value === 'number') seconds = value;
  else if (typeof value === 'bigint') seconds = Number(value);
  else if (typeof value === 'string' && value.trim() !== '') seconds = Number(value);
  else if (typeof value === 'object' && typeof value.toNumber === 'function') {
    seconds = value.toNumber();
  } else {
    return null;
  }
  if (!Number.isFinite(seconds)) return null;
  return Math.round(seconds * 1000);
}

function extractText(message) {
  const content = extractMessageContent(message);
  if (!content) return undefined;
  return (
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption
  );
}

const NON_CONTENT_FIELDS = new Set([
  'messageContextInfo',
  'senderKeyDistributionMessage',
  'protocolMessage',
  'reactionMessage',
]);

function hasUserContent(message) {
  const content = extractMessageContent(message);
  if (!content) return false;
  return Object.entries(content).some(
    ([field, value]) =>
      value !== null && value !== undefined && !NON_CONTENT_FIELDS.has(field),
  );
}

function collectSenderJids(key, isGroup) {
  const primary = isGroup ? key.participant : key.remoteJid;
  const alternate = isGroup ? key.participantAlt : key.remoteJidAlt;
  const candidates = [];
  for (const value of [primary, alternate]) {
    if (typeof value !== 'string' || value.length === 0) continue;
    const normalized = normalizeJid(value);
    if (!candidates.includes(normalized)) candidates.push(normalized);
  }
  return candidates;
}

export function createRouter({
  commands,
  config,
  logger,
  sendText,
  downloadMedia,
  sendSticker: sendStickerFile,
  afk,
  resolveJid = async () => null,
  now = Date.now,
  sentIds = createSentIds(),
  cooldownMs = DEFAULT_COOLDOWN_MS,
  maxMessageAgeMs = DEFAULT_MAX_MESSAGE_AGE_MS,
}) {
  const registry = buildRegistry(commands);
  const startedAt = now();
  const ownerJids = new Set((config.ownerJids ?? []).map((jid) => normalizeJid(jid)));
  const lastCommandAt = new Map();

  function logCommand(commandName, status, durationMs) {
    if (!logger) return;
    logger.info({ command: commandName, status, durationMs }, 'perintah');
  }

  async function sendReply(msg, chat, text) {
    const body = avoidLeadingPrefix(text, config.prefix, config.botName);
    const sent = await sendText({ chat, text: body, quoted: msg });
    if (sent?.key?.id) sentIds.add(sent.key.id);
    return sent;
  }

  async function replyUsage(msg, chat, command, runStart) {
    try {
      await sendReply(msg, chat, `Gunakan: ${withPrefix(command.usage, config.prefix)}`);
      logCommand(command.name, 'usage', now() - runStart);
      return 'usage';
    } catch {
      logCommand(command.name, 'error', now() - runStart);
      return 'error';
    }
  }

  function isAllowedSender(fromMe, senderCandidates) {
    if (config.botMode === 'public' || config.botMode === 'private') return true;
    if (fromMe) return true;
    return senderCandidates.some((jid) => ownerJids.has(jid));
  }

  async function resolveCanonicalJid(jid) {
    if (typeof jid !== 'string' || jid.length === 0) return null;
    const normalized = normalizeJid(jid);
    if (!normalized.endsWith('@lid')) return normalized;
    let resolved = null;
    try {
      resolved = await resolveJid(normalized);
    } catch {
      resolved = null;
    }
    return typeof resolved === 'string' && resolved.length > 0
      ? normalizeJid(resolved)
      : normalized;
  }

  async function resolveSenderId(candidates) {
    const direct = candidates.find((jid) => !jid.endsWith('@lid'));
    if (direct) return direct;
    for (const candidate of candidates) {
      const resolved = await resolveCanonicalJid(candidate);
      if (!resolved.endsWith('@lid')) return resolved;
    }
    return candidates[0] ?? null;
  }

  async function handleMessage(msg) {
    const key = msg?.key;
    if (!key || typeof key.id !== 'string' || key.id.length === 0) return 'ignored';
    if (sentIds.has(key.id)) return 'ignored';

    const chat = key.remoteJid;
    if (typeof chat !== 'string' || chat.length === 0) return 'ignored';
    if (chat === 'status@broadcast' || isJidBroadcast(chat) || isJidNewsletter(chat)) {
      return 'ignored';
    }

    const isGroup = isJidGroup(chat);
    if (config.botMode === 'private' && isGroup) return 'ignored';
    const fromMe = Boolean(key.fromMe);
    const senderCandidates = collectSenderJids(key, isGroup);
    if (!isAllowedSender(fromMe, senderCandidates)) return 'ignored';

    const timestampMs = timestampToMs(msg.messageTimestamp);
    if (timestampMs === null || timestampMs < startedAt - maxMessageAgeMs) {
      return 'ignored';
    }

    const message = msg.message;
    if (!message) return 'ignored';

    const text = extractText(message);
    const parsed = typeof text === 'string' ? parseCommand(text, config.prefix) : null;
    const command = parsed ? registry.byName.get(parsed.name) : null;
    const senderId = await resolveSenderId(senderCandidates);
    if (!senderId) return 'ignored';

    if (afk && command?.name !== 'afk' && hasUserContent(message)) {
      const cleared = afk.get(senderId);
      if (cleared) {
        const current = now();
        afk.clear(senderId);
        try {
          await sendReply(msg, chat, formatWelcomeBack(current - cleared.startedAt, cleared.reason));
        } catch {
          logCommand('afk', 'reply_error', now() - current);
          return 'error';
        }
        logCommand('afk', 'cleared', now() - current);
        return 'ok';
      }
    }

    if (command) {
      const current = now();
      const cooldownKey = fromMe ? 'me' : (senderCandidates[0] ?? chat);
      const last = lastCommandAt.get(cooldownKey);
      if (last !== undefined && current - last < cooldownMs) {
        logCommand(command.name, 'cooldown', 0);
        return 'cooldown';
      }
      lastCommandAt.set(cooldownKey, current);

      let args;
      let options;
      if (command.rawArgs) {
        args = parsed.body.trim();
        options = {};
      } else {
        const tokenized = tokenize(parsed.body);
        if (tokenized.error) return replyUsage(msg, chat, command, current);
        const parsedArgs = parseArgs(tokenized.tokens, command.options ?? {});
        if (parsedArgs.error) return replyUsage(msg, chat, command, current);
        args = parsedArgs.args;
        options = parsedArgs.options;
      }

      const media = findMedia(message);
      const ctx = {
        args,
        options,
        sender: senderCandidates[0] ?? chat,
        senderId,
        chat,
        isGroup,
        reply: (replyText) => sendReply(msg, chat, replyText),
        getMedia: async ({ path: destPath, maxBytes }) => {
          if (!media) return null;
          await downloadMedia({
            message: { key, message: media.content },
            path: destPath,
            maxBytes,
          });
          return { path: destPath, kind: media.kind, mimetype: media.mimetype };
        },
        sendSticker: async (stickerPath) => {
          const sent = await sendStickerFile({ chat, path: stickerPath, quoted: msg });
          if (sent?.key?.id) sentIds.add(sent.key.id);
          return sent;
        },
        afk,
        config,
        logger,
        commands: registry.list,
        messageTimestampMs: timestampMs,
        now,
      };

      try {
        await command.run(ctx);
        logCommand(command.name, 'ok', now() - current);
        return 'ok';
      } catch {
        let status = 'error';
        try {
          await sendReply(msg, chat, 'Perintah gagal dijalankan.');
        } catch {
          status = 'reply_error';
        }
        logCommand(command.name, status, now() - current);
        return status;
      }
    }

    if (typeof text === 'string' && text.startsWith(config.prefix)) return 'ignored';

    if (afk) {
      const targets = findAfkTargets(message);
      if (targets.length > 0) {
        const current = now();
        const records = [];
        const seen = new Set();
        for (const target of targets) {
          const targetId = await resolveCanonicalJid(target);
          if (!targetId || targetId === senderId || seen.has(targetId)) continue;
          seen.add(targetId);
          const record = afk.get(targetId);
          if (!record) continue;
          if (!afk.shouldNotify(targetId, chat, current)) continue;
          afk.markNotified(targetId, chat, current);
          records.push(record);
        }
        if (records.length > 0) {
          const notice = records
            .map((record) => {
              const text = formatAfkNotice(record);
              if (records.length === 1) return text;
              return `${String(record.userId).split('@')[0]}: ${text}`;
            })
            .join('\n');
          try {
            await sendReply(msg, chat, notice);
          } catch {
            for (const record of records) afk.unmarkNotified(record.userId, chat);
            logCommand('afk', 'notify_error', now() - current);
            return 'error';
          }
          logCommand('afk', 'notify', now() - current);
          return 'ok';
        }
      }
    }

    return 'ignored';
  }

  async function handleUpsert(event) {
    if (!event || event.type !== 'notify' || !Array.isArray(event.messages)) return;
    for (const msg of event.messages) {
      try {
        await handleMessage(msg);
      } catch {
        if (logger) logger.error({ status: 'router_error' }, 'kesalahan router');
      }
    }
  }

  return { handleMessage, handleUpsert };
}
