import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setImmediate as waitImmediate } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig } from '../src/config.js';
import { loadCommands } from '../src/lib/registry.js';
import { createRouter } from '../src/router.js';
import { createSentIds } from '../src/lib/sent-ids.js';
import { createAfkService } from '../src/services/afk.js';
import { openAfkStore } from '../src/store/afk.js';

const realCommands = await loadCommands();
const fixtureCommands = await (async () => {
  const projectRoot = fileURLToPath(new URL('../', import.meta.url));
  const tmpRoot = path.join(projectRoot, 'tmp');
  await mkdir(tmpRoot, { recursive: true });
  const dir = await mkdtemp(path.join(tmpRoot, 'commands-test-'));
  try {
    const source = `export default {
      name: 'contoh',
      aliases: ['cn'],
      description: 'Perintah contoh untuk tes.',
      usage: '/contoh <argumen> [--opsi]',
      example: '/contoh tes --opsi',
      options: { opsi: { type: 'boolean', alias: 'o', description: 'Contoh flag' } },
      rawArgs: false,
      heavy: false,
      async run(ctx) {
        await ctx.reply('contoh ' + ctx.args.join(',') + ' ' + ctx.options.opsi);
      },
    };\n`;
    await writeFile(path.join(dir, 'contoh.js'), source);
    return await loadCommands(pathToFileURL(`${dir}${path.sep}`));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
})();
const START = 1_700_000_000_000;

function makeHarness({
  env = {},
  extraCommands = [],
  downloadMedia,
  sendSticker,
  resolveJid,
  sendTextGate,
  sendTextFailures = 0,
} = {}) {
  const clock = { value: START };
  const config = loadConfig(env);
  const sends = [];
  const logs = { info: [], error: [] };
  const logger = {
    info(fields, msg) {
      logs.info.push({ ...fields, msg });
    },
    error(fields, msg) {
      logs.error.push({ ...fields, msg });
    },
  };
  const sentIds = createSentIds();
  let sequence = 0;
  let failures = sendTextFailures;
  const sendText = async (payload) => {
    sends.push(payload);
    sequence += 1;
    if (sendTextGate) await sendTextGate;
    if (failures > 0) {
      failures -= 1;
      throw new Error('send failed');
    }
    return { key: { id: `sent-${sequence}` } };
  };
  const commands = [...realCommands, ...fixtureCommands, ...extraCommands];
  const afkStore = openAfkStore(':memory:');
  const afk = createAfkService({ store: afkStore });
  const router = createRouter({
    commands,
    config,
    logger,
    sendText,
    sentIds,
    downloadMedia,
    sendSticker,
    afk,
    resolveJid,
    now: () => clock.value,
  });
  return { clock, config, sends, logs, sentIds, router, afk, afkStore };
}

function makeMessage({
  id = 'm1',
  chat = '628111@s.whatsapp.net',
  fromMe = false,
  text = '/ping',
  tsMs = START,
  participant,
  participantAlt,
  remoteJidAlt,
  message,
} = {}) {
  const key = { id, remoteJid: chat, fromMe };
  if (participant !== undefined) key.participant = participant;
  if (participantAlt !== undefined) key.participantAlt = participantAlt;
  if (remoteJidAlt !== undefined) key.remoteJidAlt = remoteJidAlt;
  const body = message ?? (text === null ? undefined : { conversation: text });
  return {
    key,
    message: body,
    messageTimestamp: tsMs === null || tsMs === undefined ? undefined : tsMs / 1000,
  };
}

function notify(...messages) {
  return { type: 'notify', messages };
}

test('ping dari akun bot sendiri dibalas pong dengan latensi', async () => {
  const h = makeHarness();
  const result = await h.router.handleMessage(
    makeMessage({ fromMe: true, text: '/ping', tsMs: h.clock.value - 123 }),
  );
  assert.equal(result, 'ok');
  assert.equal(h.sends.length, 1);
  assert.equal(h.sends[0].text, 'pong 123 ms');
  assert.equal(h.sends[0].chat, '628111@s.whatsapp.net');
  assert.equal(h.sentIds.has('sent-1'), true);
  assert.deepEqual(h.logs.info[0], {
    command: 'ping',
    status: 'ok',
    durationMs: 0,
    msg: 'perintah',
  });
});

test('balasan bot yang kembali lewat messages.upsert diabaikan lewat ID', async () => {
  const h = makeHarness();
  await h.router.handleUpsert(notify(makeMessage({ id: 'm1', fromMe: true, text: '/ping' })));
  assert.equal(h.sends.length, 1);
  assert.equal(h.sentIds.has('sent-1'), true);
  const echo = makeMessage({ id: 'sent-1', fromMe: true, text: '/ping' });
  assert.equal(await h.router.handleMessage(echo), 'ignored');
  assert.equal(h.sends.length, 1);
});

test('mode self mengabaikan pengguna lain total', async () => {
  const h = makeHarness();
  const result = await h.router.handleMessage(
    makeMessage({ chat: '628999@s.whatsapp.net', text: '/ping' }),
  );
  assert.equal(result, 'ignored');
  assert.equal(h.sends.length, 0);
});

test('mode self memproses pesan OWNER_JIDS', async () => {
  const h = makeHarness({ env: { OWNER_JIDS: '628222:0@s.whatsapp.net' } });
  const result = await h.router.handleMessage(
    makeMessage({ chat: '628222@s.whatsapp.net', text: '/ping' }),
  );
  assert.equal(result, 'ok');
  assert.equal(h.sends.length, 1);
});

test('mode self mengenali owner lewat JID alternatif LID', async () => {
  const h = makeHarness({ env: { OWNER_JIDS: '12345@lid' } });
  const result = await h.router.handleMessage(
    makeMessage({
      chat: '628333@s.whatsapp.net',
      remoteJidAlt: '12345@lid',
      text: '/ping',
    }),
  );
  assert.equal(result, 'ok');
});

test('mode self mencocokkan participantAlt di grup', async () => {
  const h = makeHarness({ env: { OWNER_JIDS: '628222@s.whatsapp.net' } });
  const allowed = await h.router.handleMessage(
    makeMessage({
      chat: '12345-6789@g.us',
      participant: '99999@lid',
      participantAlt: '628222:2@s.whatsapp.net',
      text: '/ping',
    }),
  );
  assert.equal(allowed, 'ok');
  const ignored = await h.router.handleMessage(
    makeMessage({
      id: 'm2',
      chat: '12345-6789@g.us',
      participant: '88888@lid',
      text: '/ping',
    }),
  );
  assert.equal(ignored, 'ignored');
  assert.equal(h.sends.length, 1);
});

test('mode public memproses pesan pengguna lain', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  const result = await h.router.handleMessage(
    makeMessage({ chat: '628999@s.whatsapp.net', text: '/ping' }),
  );
  assert.equal(result, 'ok');
  assert.equal(h.sends.length, 1);
});

test('mode private memproses chat pribadi dari pengguna lain', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'private' } });
  const result = await h.router.handleMessage(
    makeMessage({ chat: '628999@s.whatsapp.net', text: '/ping' }),
  );
  assert.equal(result, 'ok');
  assert.equal(h.sends.length, 1);
});

test('mode private mengabaikan semua pesan grup', async () => {
  const h = makeHarness({
    env: { BOT_MODE: 'private', OWNER_JIDS: '628222@s.whatsapp.net' },
  });
  const messages = [
    makeMessage({
      id: 'g1',
      chat: '12345-6789@g.us',
      participant: '628999@s.whatsapp.net',
      text: '/ping',
    }),
    makeMessage({
      id: 'g2',
      chat: '12345-6789@g.us',
      participant: '628222@s.whatsapp.net',
      text: '/ping',
    }),
    makeMessage({
      id: 'g3',
      chat: '12345-6789@g.us',
      fromMe: true,
      participant: '628000@s.whatsapp.net',
      text: '/ping',
    }),
  ];
  for (const message of messages) {
    assert.equal(await h.router.handleMessage(message), 'ignored');
  }
  assert.equal(h.sends.length, 0);
});

test('pesan tanpa prefix, prefix saja, dan perintah tak dikenal diabaikan', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  assert.equal(await h.router.handleMessage(makeMessage({ id: 'a', text: 'halo' })), 'ignored');
  assert.equal(await h.router.handleMessage(makeMessage({ id: 'b', text: '/' })), 'ignored');
  assert.equal(
    await h.router.handleMessage(makeMessage({ id: 'c', text: '/tidakada' })),
    'ignored',
  );
  assert.equal(await h.router.handleMessage(makeMessage({ id: 'd', text: null })), 'ignored');
  assert.equal(h.sends.length, 0);
});

test('nama perintah tidak peka huruf besar kecil', async () => {
  const h = makeHarness();
  const result = await h.router.handleMessage(makeMessage({ fromMe: true, text: '/PING' }));
  assert.equal(result, 'ok');
  assert.match(h.sends[0].text, /^pong \d+ ms$/);
});

test('messages.upsert hanya memproses tipe notify', async () => {
  const h = makeHarness();
  await h.router.handleUpsert({
    type: 'append',
    messages: [makeMessage({ fromMe: true, text: '/ping' })],
  });
  assert.equal(h.sends.length, 0);
  await h.router.handleUpsert(notify(makeMessage({ fromMe: true, text: '/ping' })));
  assert.equal(h.sends.length, 1);
});

test('pesan lebih tua dari dua menit sebelum bot online diabaikan', async () => {
  const h = makeHarness();
  const old = makeMessage({ fromMe: true, text: '/ping', tsMs: START - 120_001 });
  assert.equal(await h.router.handleMessage(old), 'ignored');
  assert.equal(h.sends.length, 0);

  const edge = makeMessage({ id: 'm2', fromMe: true, text: '/ping', tsMs: START - 120_000 });
  assert.equal(await h.router.handleMessage(edge), 'ok');
  assert.equal(h.sends[0].text, 'pong 120000 ms');
});

test('timestamp berbentuk Long diterima', async () => {
  const h = makeHarness();
  const msg = makeMessage({ fromMe: true, text: '/ping' });
  msg.messageTimestamp = { toNumber: () => START / 1000 - 2 };
  assert.equal(await h.router.handleMessage(msg), 'ok');
  assert.equal(h.sends[0].text, 'pong 2000 ms');
});

test('cooldown per pengguna untuk perintah ringan', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  const first = makeMessage({ id: 'a', chat: '628111@s.whatsapp.net', text: '/ping' });
  const second = makeMessage({ id: 'b', chat: '628111@s.whatsapp.net', text: '/ping' });
  assert.equal(await h.router.handleMessage(first), 'ok');
  h.clock.value += 1000;
  assert.equal(await h.router.handleMessage(second), 'cooldown');
  assert.equal(h.sends.length, 1);

  const otherUser = makeMessage({ id: 'c', chat: '628999@s.whatsapp.net', text: '/ping' });
  assert.equal(await h.router.handleMessage(otherUser), 'ok');
  assert.equal(h.sends.length, 2);

  h.clock.value += 2000;
  const third = makeMessage({ id: 'd', chat: '628111@s.whatsapp.net', text: '/ping' });
  assert.equal(await h.router.handleMessage(third), 'ok');
  assert.equal(h.sends.length, 3);
});

test('parser opsi dijalankan dan opsi salah dijawab dengan usage', async () => {
  const demo = {
    name: 'demo',
    aliases: ['d'],
    description: 'Demo argumen.',
    usage: '/demo [argumen] [--opsi]',
    example: '/demo posisi --flag',
    options: {
      flag: { type: 'boolean', alias: 'f', description: 'Flag' },
      pack: { type: 'string', alias: 'p', description: 'Pack' },
      res: { type: 'integer', alias: 'r', description: 'Resolusi' },
    },
    rawArgs: false,
    heavy: false,
    async run(ctx) {
      await ctx.reply(JSON.stringify({ args: ctx.args, options: ctx.options }));
    },
  };
  const h = makeHarness({ extraCommands: [demo] });

  const ok = await h.router.handleMessage(
    makeMessage({
      fromMe: true,
      text: '/demo posisi --res 480 tengah --pack "Nama Pack" --flag',
    }),
  );
  assert.equal(ok, 'ok');
  assert.deepEqual(JSON.parse(h.sends[0].text), {
    args: ['posisi', 'tengah'],
    options: { flag: true, pack: 'Nama Pack', res: 480 },
  });

  h.clock.value += 3000;
  const unknown = await h.router.handleMessage(
    makeMessage({ id: 'm2', fromMe: true, text: '/demo --salah' }),
  );
  assert.equal(unknown, 'usage');
  assert.equal(h.sends[1].text, 'Gunakan: /demo [argumen] [--opsi]');
  assert.equal(h.sends[1].text.startsWith('/'), false);

  h.clock.value += 3000;
  const wrongType = await h.router.handleMessage(
    makeMessage({ id: 'm3', fromMe: true, text: '/demo --res abc' }),
  );
  assert.equal(wrongType, 'usage');
  assert.equal(h.sends[2].text, 'Gunakan: /demo [argumen] [--opsi]');
});

test('rawArgs mengirim teks mentah tanpa parsing opsi', async () => {
  const raw = {
    name: 'rawdemo',
    aliases: [],
    description: 'Contoh raw.',
    usage: '/rawdemo [alasan]',
    example: '/rawdemo istirahat',
    options: {},
    rawArgs: true,
    heavy: false,
    async run(ctx) {
      await ctx.reply(JSON.stringify({ args: ctx.args, options: ctx.options }));
    },
  };
  const h = makeHarness({ extraCommands: [raw] });
  const result = await h.router.handleMessage(
    makeMessage({ fromMe: true, text: '/rawdemo makan "siang" --bukan-opsi' }),
  );
  assert.equal(result, 'ok');
  assert.deepEqual(JSON.parse(h.sends[0].text), {
    args: 'makan "siang" --bukan-opsi',
    options: {},
  });
});

test('menu otomatis menampilkan perintah dari file baru beserta detail opsi', async () => {
  const h = makeHarness();
  await h.router.handleMessage(makeMessage({ fromMe: true, text: '/menu' }));
  const list = h.sends[0].text;
  assert.equal(list.startsWith('/'), false);
  assert.match(list, /^Bot Utilitas/);
  assert.match(list, /- \/contoh <argumen> \[--opsi\]: Perintah contoh untuk tes\./);
  assert.match(list, /- \/ping: Membalas pong beserta latensi\./);

  h.clock.value += 3000;
  await h.router.handleMessage(makeMessage({ id: 'm2', fromMe: true, text: '/menu contoh' }));
  const detail = h.sends[1].text;
  assert.match(detail, /Perintah: contoh/);
  assert.match(detail, /Penggunaan: \/contoh <argumen> \[--opsi\]/);
  assert.match(detail, /Alias: \/cn/);
  assert.match(detail, /- --opsi, -o: Contoh flag \(flag\)/);
  assert.match(detail, /Contoh: \/contoh tes --opsi/);

  h.clock.value += 3000;
  await h.router.handleMessage(makeMessage({ id: 'm3', fromMe: true, text: '/menu ping' }));
  assert.match(h.sends[2].text, /Opsi: tidak ada/);
  assert.match(h.sends[2].text, /Contoh: \/ping/);

  h.clock.value += 3000;
  await h.router.handleMessage(makeMessage({ id: 'm4', fromMe: true, text: '/menu /ping' }));
  assert.match(h.sends[3].text, /Perintah: ping/);

  h.clock.value += 3000;
  await h.router.handleMessage(makeMessage({ id: 'm5', fromMe: true, text: '/menu tidakada' }));
  assert.equal(h.sends[4].text, 'Perintah tidak ditemukan.');
});

test('menu mengikuti prefix dari konfigurasi', async () => {
  const h = makeHarness({ env: { PREFIX: '!' } });
  const result = await h.router.handleMessage(
    makeMessage({ fromMe: true, text: '!menu ping' }),
  );
  assert.equal(result, 'ok');
  assert.match(h.sends[0].text, /Penggunaan: !ping/);
  assert.match(h.sends[0].text, /Contoh: !ping/);
});

test('argumen perintah salah dijawab usage', async () => {
  const h = makeHarness();
  assert.equal(
    await h.router.handleMessage(makeMessage({ fromMe: true, text: '/ping ekstra' })),
    'ok',
  );
  assert.equal(h.sends[0].text, 'Gunakan: /ping');
  h.clock.value += 3000;
  assert.equal(
    await h.router.handleMessage(makeMessage({ id: 'm2', fromMe: true, text: '/menu a b' })),
    'ok',
  );
  assert.equal(h.sends[1].text, 'Gunakan: /menu [perintah]');
});

test('balasan bot tidak pernah diawali prefix', async () => {
  const prefixReplies = {
    name: 'mulai',
    aliases: [],
    description: 'Membalas dengan prefix.',
    usage: '/mulai',
    example: '/mulai',
    options: {},
    rawArgs: false,
    heavy: false,
    async run(ctx) {
      await ctx.reply('/langsung');
    },
  };
  const h = makeHarness({ extraCommands: [prefixReplies] });
  await h.router.handleMessage(makeMessage({ fromMe: true, text: '/mulai' }));
  assert.equal(h.sends[0].text, 'Bot Utilitas: /langsung');
});

test('kesalahan perintah dibalas ringkas dan log hanya berisi field aman', async () => {
  const broken = {
    name: 'rusak',
    aliases: [],
    description: 'Selalu gagal.',
    usage: '/rusak',
    example: '/rusak',
    options: {},
    rawArgs: false,
    heavy: false,
    async run() {
      throw new Error('rahasia https://contoh.com/v 628111');
    },
  };
  const h = makeHarness({ extraCommands: [broken] });
  const result = await h.router.handleMessage(
    makeMessage({ fromMe: true, text: '/rusak' }),
  );
  assert.equal(result, 'error');
  assert.equal(h.sends[0].text, 'Perintah gagal dijalankan.');
  assert.equal(h.logs.info.length, 1);
  assert.deepEqual(Object.keys(h.logs.info[0]).sort(), [
    'command',
    'durationMs',
    'msg',
    'status',
  ]);
  assert.equal(h.logs.info[0].command, 'rusak');
  assert.equal(h.logs.info[0].status, 'error');
  assert.equal(typeof h.logs.info[0].durationMs, 'number');
  assert.doesNotMatch(JSON.stringify(h.logs.info), /contoh\.com|628111/);
});

test('pesan broadcast, newsletter, dan status diabaikan', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  assert.equal(
    await h.router.handleMessage(makeMessage({ chat: 'status@broadcast', text: '/ping' })),
    'ignored',
  );
  assert.equal(
    await h.router.handleMessage(makeMessage({ chat: '12345@newsletter', text: '/ping' })),
    'ignored',
  );
  assert.equal(
    await h.router.handleMessage(makeMessage({ chat: '12345@broadcast', text: '/ping' })),
    'ignored',
  );
  assert.equal(h.sends.length, 0);
});

const mediaProbe = {
  name: 'mediaprobe',
  aliases: [],
  description: 'Menguji ctx media.',
  usage: '/mediaprobe',
  example: '/mediaprobe',
  options: {},
  rawArgs: false,
  heavy: false,
  async run(ctx) {
    const media = await ctx.getMedia({ path: 'input.bin', maxBytes: 123 });
    const sent = media ? await ctx.sendSticker('sticker.webp') : null;
    await ctx.reply(JSON.stringify({ media, sentId: sent?.key?.id ?? null }));
  },
};

test('perintah media memakai caption dan mengirim stiker lewat ctx', async () => {
  const downloads = [];
  const stickers = [];
  const h = makeHarness({
    extraCommands: [mediaProbe],
    downloadMedia: async (payload) => {
      downloads.push(payload);
    },
    sendSticker: async (payload) => {
      stickers.push(payload);
      return { key: { id: 'sticker-1' } };
    },
  });

  const result = await h.router.handleMessage(
    makeMessage({
      fromMe: true,
      message: { imageMessage: { caption: '/mediaprobe', mimetype: 'image/png' } },
    }),
  );

  assert.equal(result, 'ok');
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].path, 'input.bin');
  assert.equal(downloads[0].maxBytes, 123);
  assert.equal(downloads[0].message.message.imageMessage.mimetype, 'image/png');
  assert.equal(stickers[0].chat, '628111@s.whatsapp.net');
  assert.equal(stickers[0].path, 'sticker.webp');
  assert.ok(stickers[0].quoted);
  assert.deepEqual(JSON.parse(h.sends[0].text), {
    media: { path: 'input.bin', kind: 'image', mimetype: 'image/png' },
    sentId: 'sticker-1',
  });
  assert.equal(h.sentIds.has('sticker-1'), true);
});

test('media dari pesan yang di-reply ikut terbaca', async () => {
  const downloads = [];
  const h = makeHarness({
    extraCommands: [mediaProbe],
    downloadMedia: async (payload) => {
      downloads.push(payload);
    },
    sendSticker: async () => ({ key: { id: 'sticker-2' } }),
  });

  const result = await h.router.handleMessage(
    makeMessage({
      fromMe: true,
      message: {
        extendedTextMessage: {
          text: '/mediaprobe',
          contextInfo: {
            quotedMessage: { videoMessage: { mimetype: 'video/mp4', gifPlayback: true } },
          },
        },
      },
    }),
  );

  assert.equal(result, 'ok');
  assert.equal(downloads[0].message.message.videoMessage.gifPlayback, true);
  assert.equal(JSON.parse(h.sends[0].text).media.kind, 'gif');
});

test('perintah tanpa media tidak mengunduh apa pun', async () => {
  let downloads = 0;
  let stickers = 0;
  const h = makeHarness({
    extraCommands: [mediaProbe],
    downloadMedia: async () => {
      downloads += 1;
    },
    sendSticker: async () => {
      stickers += 1;
    },
  });

  await h.router.handleMessage(
    makeMessage({ fromMe: true, message: { extendedTextMessage: { text: '/mediaprobe' } } }),
  );

  assert.equal(downloads, 0);
  assert.equal(stickers, 0);
  assert.deepEqual(JSON.parse(h.sends[0].text), { media: null, sentId: null });
});

const AFK_USER = '628111@s.whatsapp.net';

test('perintah afk menandai status, mengonfirmasi, dan tidak mencabut status sendiri', async () => {
  const h = makeHarness();
  assert.equal(
    await h.router.handleMessage(makeMessage({ id: 'a', fromMe: true, text: '/afk istirahat' })),
    'ok',
  );
  assert.equal(h.sends[0].text, 'Status AFK telah aktif, dengan alasan istirahat');
  assert.deepEqual(h.afk.get(AFK_USER), {
    userId: AFK_USER,
    startedAt: START,
    reason: 'istirahat',
  });

  h.clock.value += 3000;
  assert.equal(
    await h.router.handleMessage(makeMessage({ id: 'b', fromMe: true, text: '/afk' })),
    'ok',
  );
  assert.equal(h.sends[1].text, 'Status AFK telah aktif.');
  assert.deepEqual(h.afk.get(AFK_USER), {
    userId: AFK_USER,
    startedAt: START + 3000,
    reason: '',
  });
});

test('pesan berikutnya dari pengguna AFK mencabut status dan menyambut kembali', async () => {
  const h = makeHarness();
  h.afk.set(AFK_USER, 'istirahat', START - 125 * 60_000);
  assert.equal(
    await h.router.handleMessage(makeMessage({ fromMe: true, text: 'halo' })),
    'ok',
  );
  assert.equal(h.sends.length, 1);
  assert.equal(
    h.sends[0].text,
    'Selamat datang kembali! Anda telah AFK selama 2 jam 5 menit dengan alasan istirahat.',
  );
  assert.equal(h.afk.get(AFK_USER), null);
});

test('perintah lain dari pengguna AFK tidak diproses saat status dicabut', async () => {
  const h = makeHarness();
  h.afk.set(AFK_USER, 'istirahat', START - 60_000);
  assert.equal(
    await h.router.handleMessage(makeMessage({ fromMe: true, text: '/ping' })),
    'ok',
  );
  assert.equal(h.sends.length, 1);
  assert.match(h.sends[0].text, /^Selamat datang kembali/);
  assert.equal(h.afk.get(AFK_USER), null);
});

test('media tanpa teks dari pengguna AFK juga mencabut status', async () => {
  const h = makeHarness();
  h.afk.set(AFK_USER, 'istirahat', START - 125_000);
  assert.equal(
    await h.router.handleMessage(
      makeMessage({ fromMe: true, message: { imageMessage: { mimetype: 'image/png' } } }),
    ),
    'ok',
  );
  assert.equal(
    h.sends[0].text,
    'Selamat datang kembali! Anda telah AFK selama 2 menit 5 detik dengan alasan istirahat.',
  );
  assert.equal(h.afk.get(AFK_USER), null);
});

test('mention pengguna AFK di mode public dibalas dengan throttle per chat', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  h.afk.set('628222@s.whatsapp.net', 'rapat', START - 125 * 60_000);
  const mention = (id, chat) =>
    makeMessage({
      id,
      chat,
      fromMe: false,
      participant: '628999@s.whatsapp.net',
      message: {
        extendedTextMessage: {
          text: 'halo @628222',
          contextInfo: { mentionedJid: ['628222@s.whatsapp.net'] },
        },
      },
    });

  assert.equal(await h.router.handleMessage(mention('a', '12345@g.us')), 'ok');
  assert.equal(h.sends.length, 1);
  assert.equal(
    h.sends[0].text,
    'Jangan ganggu dia! Dia sedang AFK dengan alasan rapat.',
  );
  assert.equal(h.sends[0].quoted?.key?.id, 'a');
  assert.deepEqual(Object.keys(h.logs.info.at(-1)).sort(), [
    'command',
    'durationMs',
    'msg',
    'status',
  ]);

  h.clock.value += 59_999;
  assert.equal(await h.router.handleMessage(mention('b', '12345@g.us')), 'ignored');
  assert.equal(h.sends.length, 1);

  assert.equal(await h.router.handleMessage(mention('c', '67890@g.us')), 'ok');
  assert.equal(h.sends.length, 2);

  h.clock.value += 1;
  assert.equal(await h.router.handleMessage(mention('d', '12345@g.us')), 'ok');
  assert.equal(h.sends.length, 3);
});

test('dua mention bersamaan hanya menghasilkan satu balasan AFK', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const h = makeHarness({ env: { BOT_MODE: 'public' }, sendTextGate: gate });
  h.afk.set('628222@s.whatsapp.net', 'rapat', START - 60_000);
  const mention = (id, participant) =>
    makeMessage({
      id,
      chat: '12345@g.us',
      fromMe: false,
      participant,
      message: {
        extendedTextMessage: {
          text: 'halo @628222',
          contextInfo: { mentionedJid: ['628222@s.whatsapp.net'] },
        },
      },
    });

  const first = h.router.handleMessage(mention('a', '628999@s.whatsapp.net'));
  const second = h.router.handleMessage(mention('b', '628888@s.whatsapp.net'));
  await waitImmediate();
  assert.equal(h.sends.length, 1);
  release();
  assert.equal(await first, 'ok');
  assert.equal(await second, 'ignored');
  assert.equal(h.sends.length, 1);
});

test('notice AFK yang gagal dikirim bisa dicoba lagi setelah throttle dilepas', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' }, sendTextFailures: 1 });
  h.afk.set('628222@s.whatsapp.net', 'rapat', START - 60_000);
  const mention = (id) =>
    makeMessage({
      id,
      chat: '12345@g.us',
      fromMe: false,
      participant: '628999@s.whatsapp.net',
      message: {
        extendedTextMessage: {
          text: 'halo @628222',
          contextInfo: { mentionedJid: ['628222@s.whatsapp.net'] },
        },
      },
    });

  assert.equal(await h.router.handleMessage(mention('a')), 'error');
  assert.equal(h.sends.length, 1);
  assert.equal(await h.router.handleMessage(mention('b')), 'ok');
  assert.equal(h.sends.length, 2);
  assert.equal(
    h.sends[1].text,
    'Jangan ganggu dia! Dia sedang AFK dengan alasan rapat.',
  );
});

test('reply ke pesan pengguna AFK dibalas info AFK, termasuk media tanpa teks', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  h.afk.set('628222@s.whatsapp.net', 'istirahat', START - 60_000);

  assert.equal(
    await h.router.handleMessage(
      makeMessage({
        id: 'r1',
        chat: '12345@g.us',
        fromMe: false,
        participant: '628999@s.whatsapp.net',
        message: {
          extendedTextMessage: {
            text: 'oke',
            contextInfo: {
              quotedMessage: { conversation: 'istirahat dulu' },
              participant: '628222@s.whatsapp.net',
            },
          },
        },
      }),
    ),
    'ok',
  );
  assert.equal(
    h.sends[0].text,
    'Jangan ganggu dia! Dia sedang AFK dengan alasan istirahat.',
  );
  assert.equal(h.sends[0].quoted?.key?.id, 'r1');

  assert.equal(
    await h.router.handleMessage(
      makeMessage({
        id: 'r2',
        chat: '67890@g.us',
        fromMe: false,
        participant: '628999@s.whatsapp.net',
        message: {
          imageMessage: {
            mimetype: 'image/png',
            contextInfo: {
              quotedMessage: { conversation: 'foto' },
              participant: '628222@s.whatsapp.net',
            },
          },
        },
      }),
    ),
    'ok',
  );
  assert.equal(h.sends.length, 2);
});

test('identitas AFK konsisten antara LID dan nomor telepon', async () => {
  const resolved = [];
  const h = makeHarness({
    env: { BOT_MODE: 'public' },
    resolveJid: async (jid) => {
      resolved.push(jid);
      return jid === '11111@lid' ? '628222@s.whatsapp.net' : null;
    },
  });

  assert.equal(
    await h.router.handleMessage(
      makeMessage({
        id: 'a',
        chat: '12345@g.us',
        fromMe: false,
        participant: '11111@lid',
        participantAlt: '628222:2@s.whatsapp.net',
        text: '/afk istirahat',
      }),
    ),
    'ok',
  );
  assert.equal(h.sends[0].text, 'Status AFK telah aktif, dengan alasan istirahat');
  assert.equal(h.afk.get('628222@s.whatsapp.net')?.reason, 'istirahat');
  assert.equal(h.afk.get('11111@lid'), null);

  assert.equal(
    await h.router.handleMessage(
      makeMessage({
        id: 'b',
        chat: '12345@g.us',
        fromMe: false,
        participant: '628999@s.whatsapp.net',
        message: {
          extendedTextMessage: {
            text: '@11111',
            contextInfo: { mentionedJid: ['11111@lid'] },
          },
        },
      }),
    ),
    'ok',
  );
  assert.equal(
    h.sends[1].text,
    'Jangan ganggu dia! Dia sedang AFK dengan alasan istirahat.',
  );
  assert.ok(resolved.includes('11111@lid'));
});

test('beberapa pengguna AFK yang disebut digabung dalam satu balasan', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  h.afk.set('628222@s.whatsapp.net', 'rapat', START - 60_000);
  h.afk.set('628333@s.whatsapp.net', '', START - 120_000);
  assert.equal(
    await h.router.handleMessage(
      makeMessage({
        id: 'm',
        chat: '12345@g.us',
        fromMe: false,
        participant: '628999@s.whatsapp.net',
        message: {
          extendedTextMessage: {
            text: 'halo @628222 @628333',
            contextInfo: {
              mentionedJid: ['628222@s.whatsapp.net', '628333@s.whatsapp.net'],
            },
          },
        },
      }),
    ),
    'ok',
  );
  assert.equal(h.sends.length, 1);
  assert.equal(
    h.sends[0].text,
    '628222: Jangan ganggu dia! Dia sedang AFK dengan alasan rapat.\n628333: Jangan ganggu dia! Dia sedang AFK.',
  );
});

test('reply ke pengguna bukan AFK dan mention di mode self diabaikan', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'public' } });
  const reply = makeMessage({
    id: 'a',
    chat: '12345@g.us',
    fromMe: false,
    participant: '628999@s.whatsapp.net',
    message: {
      extendedTextMessage: {
        text: 'halo',
        contextInfo: {
          quotedMessage: { conversation: 'x' },
          participant: '628222@s.whatsapp.net',
        },
      },
    },
  });
  assert.equal(await h.router.handleMessage(reply), 'ignored');
  assert.equal(h.sends.length, 0);

  const self = makeHarness();
  self.afk.set('628222@s.whatsapp.net', 'istirahat', START - 1000);
  const mention = makeMessage({
    id: 'b',
    chat: '12345@g.us',
    fromMe: false,
    participant: '628999@s.whatsapp.net',
    message: {
      extendedTextMessage: {
        text: '@628222',
        contextInfo: { mentionedJid: ['628222@s.whatsapp.net'] },
      },
    },
  });
  assert.equal(await self.router.handleMessage(mention), 'ignored');
  assert.equal(self.sends.length, 0);
});
