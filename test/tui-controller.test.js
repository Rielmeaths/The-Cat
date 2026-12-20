import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../src/tui/controller.js';

function makeHarness(options = {}) {
  const calls = {
    saved: [],
    starts: 0,
    stops: 0,
    logouts: 0,
    clears: 0,
    exits: 0,
    renders: 0,
  };
  let startOptions = null;
  const runtime = {
    async stop() {
      calls.stops += 1;
      if (options.stopError) throw options.stopError;
    },
    async logout() {
      calls.logouts += 1;
      if (options.logoutError) throw options.logoutError;
      if (options.logoutHangs) return new Promise(() => {});
      return undefined;
    },
  };
  const saveValue = async (key, value) => {
    if (options.saveError) throw options.saveError;
    calls.saved.push([key, value]);
  };
  const clearSession = async () => {
    calls.clears += 1;
    if (options.clearError) throw options.clearError;
  };
  const startRuntime = async (runtimeOptions) => {
    calls.starts += 1;
    startOptions = runtimeOptions;
    if (options.startError) throw options.startError;
    return runtime;
  };
  const controller = createController({
    env: options.env ?? {},
    initialNotice: options.initialNotice ?? null,
    saveValue,
    startRuntime,
    clearSession,
    exit: () => {
      calls.exits += 1;
    },
    logoutTimeoutMs: options.logoutTimeoutMs ?? 50,
    onChange: () => {
      calls.renders += 1;
    },
  });
  return {
    controller,
    calls,
    runtime,
    startOptions: () => startOptions,
    status(event) {
      startOptions.onStatus(event);
    },
  };
}

async function press(controller, name, char) {
  return controller.handleKey({ name, char });
}

async function choose(controller, index) {
  for (let i = 0; i < index; i += 1) await press(controller, 'down');
  await press(controller, 'enter');
}

test('mulai bot menampilkan pairing lalu stop menghentikan runtime', async () => {
  const h = makeHarness();
  await press(h.controller, 'enter');
  assert.equal(h.calls.starts, 1);
  assert.equal(h.controller.state.status, 'connecting');
  h.status({ state: 'pairing', code: 'ABCD-EFGH' });
  assert.equal(h.controller.state.status, 'pairing');
  assert.equal(h.controller.state.pairingCode, 'ABCD-EFGH');
  h.startOptions().logger.info({ status: 'pairing_code' }, 'Kode pairing: ABCD-EFGH');
  assert.deepEqual(h.controller.state.logs, ['Kode pairing siap']);

  await press(h.controller, 'enter');
  assert.equal(h.calls.stops, 1);
  assert.equal(h.controller.state.status, 'stopped');
  assert.equal(h.controller.state.pairingCode, null);
});

test('start gagal karena nomor kosong membuka layar nomor', async () => {
  const h = makeHarness({
    startError: new Error('PAIRING_NUMBER wajib diisi untuk pairing pertama'),
  });
  await press(h.controller, 'enter');
  assert.equal(h.controller.state.screen, 'number');
  assert.equal(h.controller.state.notice.kind, 'error');
  assert.match(h.controller.state.notice.text, /nomor HP/i);
});

test('start dengan konfigurasi tidak valid menampilkan error tanpa memulai runtime', async () => {
  const h = makeHarness({ env: { BOT_MODE: 'admin' } });
  await press(h.controller, 'enter');
  assert.equal(h.calls.starts, 0);
  assert.equal(h.controller.state.notice.kind, 'error');
  assert.match(h.controller.state.notice.text, /BOT_MODE/);
});

test('nomor HP disimpan dan nomor tidak valid ditolak', async () => {
  const h = makeHarness();
  await choose(h.controller, 1);
  assert.equal(h.controller.state.screen, 'number');
  await press(h.controller, 'text', '628123456789');
  await press(h.controller, 'enter');
  assert.deepEqual(h.calls.saved, [['PAIRING_NUMBER', '628123456789']]);
  assert.equal(h.controller.state.env.PAIRING_NUMBER, '628123456789');
  assert.equal(h.controller.state.screen, 'menu');

  await choose(h.controller, 1);
  await press(h.controller, 'text', '123');
  await press(h.controller, 'enter');
  assert.match(h.controller.state.inputError, /6-15 digit/);
  assert.equal(h.calls.saved.length, 1);
});

test('mode private disimpan dan menandai restart saat bot berjalan', async () => {
  const h = makeHarness();
  await press(h.controller, 'enter');
  await choose(h.controller, 3);
  assert.equal(h.controller.state.screen, 'mode');
  await press(h.controller, 'down');
  await press(h.controller, 'down');
  await press(h.controller, 'enter');
  assert.deepEqual(h.calls.saved, [['BOT_MODE', 'private']]);
  assert.equal(h.controller.state.env.BOT_MODE, 'private');
  assert.equal(h.controller.state.restartNeeded, true);
  assert.match(h.controller.state.notice.text, /Restart/);

  await choose(h.controller, 0);
  assert.equal(h.controller.state.restartNeeded, false);
});

test('pengaturan bisa diubah dan kesalahan validasi tetap di layar edit', async () => {
  const h = makeHarness();
  await choose(h.controller, 3);
  assert.equal(h.controller.state.screen, 'settings');
  await press(h.controller, 'enter');
  assert.equal(h.controller.state.screen, 'edit');
  assert.equal(h.controller.state.editKey, 'OWNER_JIDS');
  await press(h.controller, 'text', '628111@s.whatsapp.net');
  await press(h.controller, 'enter');
  assert.deepEqual(h.calls.saved, [['OWNER_JIDS', '628111@s.whatsapp.net']]);
  assert.equal(h.controller.state.screen, 'settings');

  const failing = makeHarness({
    saveError: new Error('Konfigurasi tidak valid: PREFIX harus satu karakter tanpa spasi'),
  });
  await choose(failing.controller, 3);
  await press(failing.controller, 'enter');
  await press(failing.controller, 'text', 'ab');
  await press(failing.controller, 'enter');
  assert.equal(failing.controller.state.screen, 'edit');
  assert.match(failing.controller.state.inputError, /satu karakter/);
});

test('status fatal menghentikan tampilan berjalan dan bisa mulai lagi', async () => {
  const h = makeHarness();
  await press(h.controller, 'enter');
  h.status({ state: 'connected' });
  h.status({ state: 'fatal', message: 'Sesi WhatsApp berakhir' });
  assert.equal(h.controller.state.status, 'error');
  assert.equal(h.controller.state.busy, false);
  assert.match(h.controller.state.notice.text, /Sesi WhatsApp berakhir/);
  await press(h.controller, 'enter');
  assert.equal(h.calls.starts, 2);
});

test('log perintah tampil dan layar log bisa digulir', async () => {
  const h = makeHarness();
  await press(h.controller, 'enter');
  for (let i = 0; i < 12; i += 1) {
    h.startOptions().logger.info({ command: 'ping', status: 'ok', durationMs: i }, 'perintah');
  }
  assert.equal(h.controller.state.logs.length, 12);
  await choose(h.controller, 7);
  assert.equal(h.controller.state.screen, 'logs');
  await press(h.controller, 'up');
  assert.equal(h.controller.state.logScroll, 1);
  await press(h.controller, 'escape');
  assert.equal(h.controller.state.screen, 'menu');
});

test('logout hanya bisa saat terhubung dan menghapus sesi setelah berhasil', async () => {
  const notConnected = makeHarness();
  await choose(notConnected.controller, 4);
  assert.equal(notConnected.controller.state.screen, 'menu');
  assert.match(notConnected.controller.state.notice.text, /terhubung/i);

  const h = makeHarness();
  await press(h.controller, 'enter');
  h.status({ state: 'connected' });
  await choose(h.controller, 5);
  assert.equal(h.controller.state.screen, 'confirm');
  await press(h.controller, 'text', 'y');
  assert.equal(h.calls.logouts, 1);
  assert.equal(h.calls.stops, 1);
  assert.equal(h.calls.clears, 1);
  assert.equal(h.controller.state.status, 'stopped');
  assert.match(h.controller.state.notice.text, /berhasil/i);
});

test('logout gagal atau timeout tidak menghapus sesi lokal', async () => {
  const failing = makeHarness({ logoutError: new Error('jaringan') });
  await press(failing.controller, 'enter');
  failing.status({ state: 'connected' });
  await choose(failing.controller, 5);
  await press(failing.controller, 'text', 'y');
  assert.equal(failing.calls.clears, 0);
  assert.equal(failing.calls.stops, 1);
  assert.match(failing.controller.state.notice.text, /tidak dihapus/i);

  const timeout = makeHarness({ logoutHangs: true, logoutTimeoutMs: 5 });
  await press(timeout.controller, 'enter');
  timeout.status({ state: 'connected' });
  await choose(timeout.controller, 5);
  await press(timeout.controller, 'text', 'y');
  assert.equal(timeout.calls.clears, 0);
  assert.equal(timeout.calls.stops, 1);
  assert.match(timeout.controller.state.notice.text, /waktu habis/i);
});

test('reset sesi lokal menghentikan bot lalu menghapus file sesi', async () => {
  const h = makeHarness();
  await press(h.controller, 'enter');
  await choose(h.controller, 6);
  assert.equal(h.controller.state.screen, 'confirm');
  await press(h.controller, 'text', 'y');
  assert.equal(h.calls.stops, 1);
  assert.equal(h.calls.clears, 1);
  assert.equal(h.controller.state.status, 'stopped');
  assert.match(h.controller.state.notice.text, /Sesi lokal dihapus/);

  const canceled = makeHarness();
  await choose(canceled.controller, 5);
  await press(canceled.controller, 'text', 'n');
  assert.equal(canceled.calls.clears, 0);
  assert.equal(canceled.controller.state.screen, 'menu');
});

test('restart menghentikan lalu menjalankan bot lagi', async () => {
  const h = makeHarness();
  await press(h.controller, 'enter');
  await choose(h.controller, 1);
  assert.equal(h.calls.stops, 1);
  assert.equal(h.calls.starts, 2);
});

test('keluar langsung saat berhenti dan minta konfirmasi saat berjalan', async () => {
  const stopped = makeHarness();
  await choose(stopped.controller, 7);
  assert.equal(stopped.calls.exits, 1);

  const running = makeHarness();
  await press(running.controller, 'enter');
  await choose(running.controller, 8);
  assert.equal(running.controller.state.screen, 'confirm');
  assert.equal(running.calls.exits, 0);
  await press(running.controller, 'text', 'y');
  assert.equal(running.calls.stops, 1);
  assert.equal(running.calls.exits, 1);
});
