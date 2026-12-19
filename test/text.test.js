import test from 'node:test';
import assert from 'node:assert/strict';
import { avoidLeadingPrefix, withPrefix } from '../src/lib/text.js';

test('withPrefix mengganti prefix standar sesuai konfigurasi', () => {
  assert.equal(withPrefix('/ping', '/'), '/ping');
  assert.equal(withPrefix('/menu ping', '!'), '!menu ping');
  assert.equal(withPrefix('tanpa prefix', '!'), 'tanpa prefix');
});

test('avoidLeadingPrefix mencegah balasan diawali prefix', () => {
  assert.equal(avoidLeadingPrefix('pong', '/', 'Bot Utilitas'), 'pong');
  assert.equal(avoidLeadingPrefix('/mulai', '/', 'Bot Utilitas'), 'Bot Utilitas: /mulai');
  assert.equal(avoidLeadingPrefix('!mulai', '!', 'Bot Utilitas'), 'Bot Utilitas: !mulai');
});
