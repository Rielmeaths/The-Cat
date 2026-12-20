import { startBot } from '../bot.js';
import { loadConfig } from '../config.js';
import { saveEnvValue } from '../services/env-file.js';
import { removeAuthFiles } from '../services/session.js';
import { appendInput, backspaceInput } from './input.js';
import { MAX_LOG_LINES, formatLogEntry } from './logs.js';
import { MODES, SETTING_FIELDS, fieldByKey } from './settings.js';
import { createInitialState, currentMode, menuItems } from './state.js';

function configErrorMessage(error, fallback) {
  const message = error instanceof Error && error.message ? error.message : '';
  return (message || fallback).replace(/^Konfigurasi tidak valid:\s*/, '');
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('waktu habis')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createController({
  env = {},
  initialNotice = null,
  saveValue = saveEnvValue,
  startRuntime = (options) => startBot(options),
  clearSession = removeAuthFiles,
  exit = () => process.exit(0),
  logoutTimeoutMs = 10_000,
  onChange = () => {},
} = {}) {
  const state = createInitialState({ env, initialNotice });
  let runtime = null;
  let runToken = 0;
  let exiting = false;

  function notify() {
    onChange();
  }

  function setNotice(kind, text) {
    state.notice = text ? { kind, text } : null;
  }

  function addLog(fields) {
    state.logs.push(formatLogEntry(fields));
    if (state.logs.length > MAX_LOG_LINES) {
      state.logs.splice(0, state.logs.length - MAX_LOG_LINES);
    }
    state.logScroll = Math.min(state.logScroll, Math.max(0, state.logs.length - 1));
    notify();
  }

  const runtimeLogger = {
    debug: addLog,
    info: addLog,
    warn: addLog,
    error: addLog,
  };

  function openNumber(message = null) {
    state.screen = 'number';
    state.input = '';
    state.inputError = '';
    state.notice = message ? { kind: 'error', text: message } : null;
  }

  function openMode() {
    const index = MODES.findIndex((mode) => mode.value === currentMode(state.env));
    state.modeIndex = index >= 0 ? index : 0;
    state.screen = 'mode';
    state.notice = null;
  }

  function openSettings() {
    state.screen = 'settings';
    state.notice = null;
  }

  function openEdit() {
    const field = SETTING_FIELDS[state.settingsIndex];
    if (!field) return;
    state.editKey = field.key;
    state.input = '';
    state.inputError = '';
    state.screen = 'edit';
    state.notice = null;
  }

  function openLogs() {
    state.screen = 'logs';
    state.logScroll = 0;
    state.notice = null;
  }

  function openConfirm(action, message) {
    state.screen = 'confirm';
    state.confirm = { action, message };
    state.notice = null;
  }

  function returnToMenu() {
    state.screen = 'menu';
    state.menuIndex = 0;
    state.input = '';
    state.inputError = '';
    state.editKey = null;
    state.confirm = null;
  }

  async function persist(key, value) {
    await saveValue(key, value);
    state.env = { ...state.env, [key]: value };
    if (runtime) state.restartNeeded = true;
  }

  function applyStatus(token, event) {
    if (token !== runToken || !event || typeof event !== 'object') return;
    switch (event.state) {
      case 'fatal':
        runToken += 1;
        runtime = null;
        state.status = 'error';
        state.pairingCode = null;
        state.reconnectDelayMs = null;
        state.busy = false;
        state.restartNeeded = false;
        setNotice('error', event.message || 'Sesi WhatsApp berhenti.');
        break;
      case 'connecting':
        state.status = 'connecting';
        state.pairingCode = null;
        state.reconnectDelayMs = null;
        break;
      case 'pairing':
        state.status = 'pairing';
        state.pairingCode = typeof event.code === 'string' ? event.code : null;
        state.reconnectDelayMs = null;
        setNotice(null);
        break;
      case 'pairing_error':
        state.status = 'pairing_error';
        state.pairingCode = null;
        setNotice('error', 'Gagal meminta kode pairing. Periksa nomor HP lalu restart bot.');
        break;
      case 'connected':
        state.status = 'connected';
        state.pairingCode = null;
        state.reconnectDelayMs = null;
        setNotice(null);
        break;
      case 'reconnecting':
        state.status = 'reconnecting';
        state.pairingCode = null;
        state.reconnectDelayMs = Number.isFinite(event.delayMs) ? event.delayMs : null;
        break;
      default:
        return;
    }
    notify();
  }

  async function startAction() {
    if (state.busy || runtime) return;
    let config;
    try {
      config = loadConfig(state.env);
    } catch (error) {
      setNotice('error', configErrorMessage(error, 'Konfigurasi tidak valid.'));
      notify();
      return;
    }

    const token = ++runToken;
    state.busy = true;
    state.status = 'starting';
    state.pairingCode = null;
    state.reconnectDelayMs = null;
    state.restartNeeded = false;
    setNotice(null);
    notify();

    try {
      const handle = await startRuntime({
        config,
        logger: runtimeLogger,
        onStatus: (event) => applyStatus(token, event),
      });
      if (token !== runToken) {
        await Promise.resolve(handle.stop()).catch(() => {});
        return;
      }
      runtime = handle;
      if (state.status === 'starting') state.status = 'connecting';
    } catch (error) {
      if (token === runToken) {
        runtime = null;
        state.status = 'stopped';
        state.pairingCode = null;
        state.reconnectDelayMs = null;
        const message = configErrorMessage(error, 'Gagal memulai bot.');
        if (message.includes('PAIRING_NUMBER')) {
          openNumber('Isi nomor HP dulu untuk pairing.');
        } else {
          setNotice('error', message);
        }
      }
    } finally {
      if (token === runToken) state.busy = false;
      notify();
    }
  }

  async function stopRuntime(notice = null) {
    const handle = runtime;
    runtime = null;
    runToken += 1;
    state.busy = true;
    state.status = 'stopping';
    state.pairingCode = null;
    state.reconnectDelayMs = null;
    notify();

    let stopped = true;
    if (handle) {
      try {
        await handle.stop();
      } catch {
        stopped = false;
      }
    }
    state.status = stopped ? 'stopped' : 'error';
    state.busy = false;
    state.restartNeeded = false;
    if (stopped) {
      if (notice) setNotice('info', notice);
    } else {
      setNotice('error', 'Gagal menghentikan bot.');
    }
    notify();
    return stopped;
  }

  async function startFromMenu() {
    await startAction();
  }

  async function stopFromMenu() {
    await stopRuntime('Bot dihentikan.');
  }

  async function restartAction() {
    if (state.busy) return;
    if (runtime) {
      const stopped = await stopRuntime();
      if (!stopped) return;
    }
    await startAction();
  }

  async function logoutAction() {
    if (state.busy) return;
    const handle = runtime;
    if (!handle || state.status !== 'connected') {
      setNotice('error', 'Logout hanya tersedia saat bot terhubung.');
      notify();
      return;
    }

    runtime = null;
    runToken += 1;
    state.busy = true;
    state.status = 'stopping';
    state.pairingCode = null;
    state.reconnectDelayMs = null;
    notify();

    let loggedOut = false;
    try {
      await withTimeout(Promise.resolve().then(() => handle.logout()), logoutTimeoutMs);
      loggedOut = true;
    } catch {
      loggedOut = false;
    }

    let stopped = true;
    try {
      await handle.stop();
    } catch {
      stopped = false;
    }

    state.status = stopped ? 'stopped' : 'error';
    state.busy = false;
    state.restartNeeded = false;
    if (!stopped) {
      setNotice('error', 'Gagal menghentikan bot. Sesi lokal tidak dihapus.');
    } else if (!loggedOut) {
      setNotice('error', 'Logout gagal atau waktu habis. Sesi lokal tidak dihapus.');
    } else {
      try {
        await clearSession();
        setNotice('info', 'Logout berhasil. Sesi login lokal dihapus.');
      } catch {
        setNotice('error', 'Logout terkirim, tetapi gagal menghapus sesi lokal.');
      }
    }
    notify();
  }

  async function resetAction() {
    if (state.busy) return;
    state.busy = true;
    state.pairingCode = null;
    state.reconnectDelayMs = null;
    let stopped = true;
    if (runtime) {
      const handle = runtime;
      runtime = null;
      runToken += 1;
      state.status = 'stopping';
      notify();
      try {
        await handle.stop();
      } catch {
        stopped = false;
      }
    }

    if (!stopped) {
      state.status = 'error';
      setNotice('error', 'Gagal menghentikan bot. Sesi lokal tidak dihapus.');
    } else {
      state.status = 'stopped';
      try {
        await clearSession();
        setNotice(
          'info',
          'Sesi lokal dihapus. Jika perangkat masih tertaut, putuskan dari aplikasi WhatsApp.',
        );
      } catch {
        setNotice('error', 'Gagal menghapus sesi lokal.');
      }
    }
    state.busy = false;
    state.restartNeeded = false;
    notify();
  }

  async function quitNow() {
    if (exiting) return;
    exiting = true;
    const handle = runtime;
    runtime = null;
    runToken += 1;
    if (handle) {
      state.busy = true;
      state.status = 'stopping';
      state.pairingCode = null;
      notify();
      try {
        await handle.stop();
      } catch {
        // Tetap keluar; runtime sudah tidak dipakai.
      }
    }
    state.status = 'stopped';
    state.busy = false;
    state.restartNeeded = false;
    notify();
    exit();
  }

  async function requestQuit() {
    if (runtime) {
      openConfirm('quit', 'Bot masih berjalan. Hentikan bot dan keluar?');
      notify();
      return;
    }
    await quitNow();
  }

  async function runConfirmed(action) {
    if (action === 'logout') await logoutAction();
    else if (action === 'reset') await resetAction();
    else if (action === 'quit') await quitNow();
  }

  async function saveNumber() {
    if (state.busy) return;
    const value = state.input.trim();
    if (value !== '' && !/^\d{6,15}$/.test(value)) {
      state.inputError = 'Nomor HP harus 6-15 digit angka tanpa tanda +.';
      notify();
      return;
    }
    state.busy = true;
    state.inputError = '';
    notify();
    try {
      await persist('PAIRING_NUMBER', value);
      const running = Boolean(runtime);
      returnToMenu();
      setNotice(
        'info',
        value
          ? running
            ? 'Nomor disimpan. Restart atau reset sesi untuk menerapkan.'
            : 'Nomor HP disimpan.'
          : 'Nomor HP dikosongkan.',
      );
    } catch (error) {
      state.inputError = configErrorMessage(error, 'Gagal menyimpan nomor HP.');
    } finally {
      state.busy = false;
      notify();
    }
  }

  async function saveMode() {
    if (state.busy) return;
    const mode = MODES[state.modeIndex]?.value;
    if (!mode) return;
    state.busy = true;
    notify();
    try {
      await persist('BOT_MODE', mode);
      returnToMenu();
      setNotice(
        'info',
        runtime ? 'Mode disimpan. Restart bot untuk menerapkan.' : 'Mode bot disimpan.',
      );
    } catch (error) {
      setNotice('error', configErrorMessage(error, 'Gagal menyimpan mode.'));
    } finally {
      state.busy = false;
      notify();
    }
  }

  async function saveEdit() {
    if (state.busy) return;
    const field = fieldByKey(state.editKey);
    if (!field) return;
    state.busy = true;
    state.inputError = '';
    notify();
    try {
      await persist(field.key, state.input.trim());
      state.screen = 'settings';
      state.editKey = null;
      state.input = '';
      setNotice(
        'info',
        runtime ? 'Pengaturan disimpan. Restart bot untuk menerapkan.' : 'Pengaturan disimpan.',
      );
    } catch (error) {
      state.inputError = configErrorMessage(error, 'Gagal menyimpan pengaturan.');
    } finally {
      state.busy = false;
      notify();
    }
  }

  async function handleMenuKey(input) {
    const items = menuItems(state);
    const index = Math.min(Math.max(0, state.menuIndex), items.length - 1);
    if (input.name === 'up') {
      state.menuIndex = Math.max(0, index - 1);
      notify();
      return;
    }
    if (input.name === 'down') {
      state.menuIndex = Math.min(items.length - 1, index + 1);
      notify();
      return;
    }
    if (input.name === 'text' && (input.char === 'q' || input.char === 'Q')) {
      await requestQuit();
      return;
    }
    if (input.name !== 'enter') return;

    const item = items[index];
    if (!item) return;
    switch (item.id) {
      case 'start':
        await startFromMenu();
        break;
      case 'stop':
        await stopFromMenu();
        break;
      case 'restart':
        await restartAction();
        break;
      case 'number':
        openNumber();
        notify();
        break;
      case 'mode':
        openMode();
        notify();
        break;
      case 'settings':
        openSettings();
        notify();
        break;
      case 'logout':
        if (!runtime || state.status !== 'connected') {
          setNotice('error', 'Logout hanya tersedia saat bot terhubung.');
          notify();
        } else {
          openConfirm('logout', 'Logout dari WhatsApp dan hapus sesi login lokal?');
          notify();
        }
        break;
      case 'reset':
        openConfirm(
          'reset',
          'Hentikan bot bila berjalan dan hapus sesi login lokal? Database AFK tidak dihapus.',
        );
        notify();
        break;
      case 'logs':
        openLogs();
        notify();
        break;
      case 'quit':
        await requestQuit();
        break;
      default:
        break;
    }
  }

  async function handleNumberKey(input) {
    if (input.name === 'escape') {
      returnToMenu();
      notify();
      return;
    }
    if (input.name === 'enter') {
      await saveNumber();
      return;
    }
    if (input.name === 'backspace') {
      state.input = backspaceInput(state.input);
      state.inputError = '';
      notify();
      return;
    }
    if (input.name === 'text') {
      state.input = appendInput(state.input, input.char, { digitsOnly: true, maxLength: 15 });
      state.inputError = '';
      notify();
    }
  }

  async function handleModeKey(input) {
    if (input.name === 'escape') {
      returnToMenu();
      notify();
      return;
    }
    if (input.name === 'up') {
      state.modeIndex = Math.max(0, state.modeIndex - 1);
      notify();
      return;
    }
    if (input.name === 'down') {
      state.modeIndex = Math.min(MODES.length - 1, state.modeIndex + 1);
      notify();
      return;
    }
    if (input.name === 'enter') await saveMode();
  }

  async function handleSettingsKey(input) {
    if (input.name === 'escape') {
      returnToMenu();
      notify();
      return;
    }
    if (input.name === 'up') {
      state.settingsIndex = Math.max(0, state.settingsIndex - 1);
      notify();
      return;
    }
    if (input.name === 'down') {
      state.settingsIndex = Math.min(SETTING_FIELDS.length - 1, state.settingsIndex + 1);
      notify();
      return;
    }
    if (input.name === 'enter') {
      openEdit();
      notify();
    }
  }

  async function handleEditKey(input) {
    if (input.name === 'escape') {
      state.screen = 'settings';
      state.input = '';
      state.inputError = '';
      state.editKey = null;
      notify();
      return;
    }
    if (input.name === 'enter') {
      await saveEdit();
      return;
    }
    if (input.name === 'backspace') {
      state.input = backspaceInput(state.input);
      state.inputError = '';
      notify();
      return;
    }
    if (input.name === 'text') {
      state.input = appendInput(state.input, input.char);
      state.inputError = '';
      notify();
    }
  }

  async function handleLogsKey(input) {
    if (input.name === 'escape') {
      returnToMenu();
      notify();
      return;
    }
    const maximum = Math.max(0, state.logs.length - 1);
    if (input.name === 'up') state.logScroll = Math.min(maximum, state.logScroll + 1);
    else if (input.name === 'down') state.logScroll = Math.max(0, state.logScroll - 1);
    else if (input.name === 'pageup') state.logScroll = Math.min(maximum, state.logScroll + 10);
    else if (input.name === 'pagedown') state.logScroll = Math.max(0, state.logScroll - 10);
    else return;
    notify();
  }

  async function handleConfirmKey(input) {
    if (input.name === 'escape') {
      returnToMenu();
      notify();
      return;
    }
    if (input.name !== 'text' || !input.char) return;
    const answer = input.char.toLowerCase();
    if (answer === 'n') {
      returnToMenu();
      notify();
      return;
    }
    if (answer !== 'y') return;
    const action = state.confirm?.action;
    returnToMenu();
    notify();
    await runConfirmed(action);
  }

  async function handleKey(input) {
    if (!input || typeof input !== 'object') return;
    if (input.name === 'ctrl-c') {
      await quitNow();
      return;
    }
    if (state.busy) return;
    if (state.screen === 'menu') await handleMenuKey(input);
    else if (state.screen === 'number') await handleNumberKey(input);
    else if (state.screen === 'mode') await handleModeKey(input);
    else if (state.screen === 'settings') await handleSettingsKey(input);
    else if (state.screen === 'edit') await handleEditKey(input);
    else if (state.screen === 'logs') await handleLogsKey(input);
    else if (state.screen === 'confirm') await handleConfirmKey(input);
  }

  return { state, handleKey, quitNow };
}
