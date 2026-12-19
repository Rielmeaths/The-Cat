import test from 'node:test';
import assert from 'node:assert/strict';
import { findMedia } from '../src/lib/media-message.js';

test('findMedia mengenali gambar pada pesan sendiri', () => {
  const image = { mimetype: 'image/png', caption: '/sticker' };
  const result = findMedia({ imageMessage: image });
  assert.equal(result.kind, 'image');
  assert.equal(result.mimetype, 'image/png');
  assert.equal(result.content.imageMessage, image);
});

test('findMedia mengenali video dan GIF', () => {
  const video = findMedia({ videoMessage: { mimetype: 'video/mp4' } });
  assert.equal(video.kind, 'video');

  const gif = findMedia({ videoMessage: { mimetype: 'video/mp4', gifPlayback: true } });
  assert.equal(gif.kind, 'gif');

  const gifImage = findMedia({ documentMessage: { mimetype: 'image/gif' } });
  assert.equal(gifImage.kind, 'gif');
});

test('findMedia mengambil media dari pesan yang di-reply', () => {
  const quoted = { documentMessage: { mimetype: 'image/jpeg' } };
  const result = findMedia({
    extendedTextMessage: { text: '/sticker', contextInfo: { quotedMessage: quoted } },
  });
  assert.equal(result.kind, 'image');
  assert.equal(result.mimetype, 'image/jpeg');
});

test('findMedia membuka pembungkus pesan sementara', () => {
  const result = findMedia({
    ephemeralMessage: { message: { imageMessage: { mimetype: 'image/webp' } } },
  });
  assert.equal(result.kind, 'image');
});

test('findMedia menolak pesan bukan media atau dokumen non-gambar', () => {
  assert.equal(findMedia({ conversation: '/sticker' }), null);
  assert.equal(findMedia({ documentMessage: { mimetype: 'application/pdf' } }), null);
  assert.equal(
    findMedia({ extendedTextMessage: { text: '/sticker', contextInfo: {} } }),
    null,
  );
});
