import { extractMessageContent } from 'baileys';

const MEDIA_FIELDS = ['imageMessage', 'videoMessage', 'documentMessage'];

function describe(content) {
  for (const field of MEDIA_FIELDS) {
    const media = content?.[field];
    if (!media) continue;
    const mimetype = typeof media.mimetype === 'string' ? media.mimetype.toLowerCase() : '';
    let kind;
    if (mimetype === 'image/gif' || (field === 'videoMessage' && media.gifPlayback)) kind = 'gif';
    else if (mimetype.startsWith('video/')) kind = 'video';
    else if (mimetype.startsWith('image/')) kind = 'image';
    else return null;
    return { kind, mimetype, content };
  }
  return null;
}

export function findMedia(message) {
  const content = extractMessageContent(message);
  if (!content) return null;
  const own = describe(content);
  if (own) return own;
  const quoted = content.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!quoted) return null;
  return describe(extractMessageContent(quoted));
}
