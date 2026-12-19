import test from 'node:test';
import assert from 'node:assert/strict';
import { findAfkTargets } from '../src/lib/afk-targets.js';

test('findAfkTargets membaca mentionedJid', () => {
  const targets = findAfkTargets({
    extendedTextMessage: {
      text: 'halo @628111',
      contextInfo: { mentionedJid: ['628111@s.whatsapp.net', null, ''] },
    },
  });
  assert.deepEqual(targets, ['628111@s.whatsapp.net']);
});

test('findAfkTargets membaca pengirim pesan yang di-reply', () => {
  const targets = findAfkTargets({
    imageMessage: {
      contextInfo: {
        quotedMessage: { conversation: 'foto' },
        participant: '628222@s.whatsapp.net',
      },
    },
  });
  assert.deepEqual(targets, ['628222@s.whatsapp.net']);
});

test('findAfkTargets menggabungkan mention dan reply serta membuka pembungkus', () => {
  const targets = findAfkTargets({
    ephemeralMessage: {
      message: {
        extendedTextMessage: {
          contextInfo: {
            mentionedJid: ['628111@s.whatsapp.net'],
            quotedMessage: { conversation: 'x' },
            participant: '628222@s.whatsapp.net',
          },
        },
      },
    },
  });
  assert.deepEqual(targets, ['628111@s.whatsapp.net', '628222@s.whatsapp.net']);
});

test('findAfkTargets mengembalikan daftar kosong tanpa konteks mention/reply', () => {
  assert.deepEqual(findAfkTargets({ conversation: 'halo' }), []);
  assert.deepEqual(findAfkTargets(null), []);
  assert.deepEqual(
    findAfkTargets({ extendedTextMessage: { contextInfo: { quotedMessage: { conversation: 'x' } } } }),
    [],
  );
});
