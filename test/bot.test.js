import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as waitImmediate } from 'node:timers/promises';
import { startBot } from '../src/bot.js';
import { loadConfig } from '../src/config.js';

function makeLogger() {
  const logs = [];
  const record = (level) => (fields, message) => {
    logs.push({ level, ...fields, message });
  };
  return {
    logs,
    info: record('info'),
    warn: record('warn'),
    error: record('error'),
    debug: record('debug'),
  };
}

function makeStore() {
  return {
    closed: 0,
    get() {
      return null;
    },
    set() {},
    remove() {},
    close() {
      this.closed += 1;
    },
  };
}

function makeConnection(overrides = {}) {
  const calls = { stopped: 0, logout: 0, args: null };
  const startConnection = async (args) => {
    calls.args = args;
    return {
      async stop() {
        calls.stopped += 1;
      },
      async logout() {
        calls.logout += 1;
      },
      ...overrides,
    };
  };
  return { calls, startConnection };
}

function makeDeps(overrides = {}) {
  const store = makeStore();
  const connection = makeConnection();
  let prepared = 0;
  return {
    store,
    calls: connection.calls,
    prepared: () => prepared,
    deps: {
      prepareTmp: async () => {
        prepared += 1;
      },
      openStore: async () => store,
      startConnection: connection.startConnection,
      ...overrides,
    },
  };
}

test('startBot menjalankan koneksi, stop idempoten, dan logout diteruskan', async () => {
  const logged = makeDeps();
  const logger = makeLogger();
  const statuses = [];
  const handle = await startBot({
    config: loadConfig({}),
    logger,
    onStatus: (event) => statuses.push(event),
    deps: logged.deps,
  });
  assert.equal(logged.calls.args.config.botMode, 'self');
  assert.equal(logged.prepared(), 1);
  assert.equal(typeof logged.calls.args.onMessage, 'function');
  await handle.stop();
  await handle.stop();
  assert.equal(logged.calls.stopped, 1);
  assert.equal(logged.store.closed, 1);
  await handle.logout();
  assert.equal(logged.calls.logout, 1);
  logged.calls.args.onStatus({ state: 'connected' });
  assert.deepEqual(statuses, [{ state: 'connected' }]);
});

test('startBot meneruskan status fatal dan menghentikan resource tanpa exit', async () => {
  const logged = makeDeps();
  const logger = makeLogger();
  const statuses = [];
  const handle = await startBot({
    config: loadConfig({}),
    logger,
    onStatus: (event) => statuses.push(event),
    deps: logged.deps,
  });
  logged.calls.args.onFatal('Sesi WhatsApp berakhir');
  await waitImmediate();
  assert.deepEqual(statuses, [{ state: 'fatal', message: 'Sesi WhatsApp berakhir' }]);
  assert.equal(logged.calls.stopped, 1);
  assert.equal(logged.store.closed, 1);
  await handle.stop();
  assert.equal(logged.calls.stopped, 1);
});

test('startBot menutup store bila start koneksi gagal', async () => {
  const logged = makeDeps({
    startConnection: async () => {
      throw new Error('Koneksi ditolak');
    },
  });
  const logger = makeLogger();
  await assert.rejects(
    () => startBot({ config: loadConfig({}), logger, deps: logged.deps }),
    /Koneksi ditolak/,
  );
  assert.equal(logged.store.closed, 1);
  assert.equal(
    logger.logs.some((entry) => entry.status === 'connection_error'),
    true,
  );
});
