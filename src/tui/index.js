import { emitKeypressEvents } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { readEnv } from '../services/env-file.js';
import { createController } from './controller.js';
import { mapKeypress } from './input.js';
import { renderTui } from './render.js';

const ENTER_SCREEN = '\x1b[?1049h\x1b[?25l';
const LEAVE_SCREEN = '\x1b[?25h\x1b[?1049l';

export async function runTui({ input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY || !output.isTTY) {
    throw new Error('TUI butuh terminal interaktif');
  }

  let env = { ...process.env };
  let initialNotice = null;
  try {
    env = { ...env, ...(await readEnv()) };
  } catch (error) {
    initialNotice = { kind: 'error', text: error.message };
  }

  let restored = false;
  function restore() {
    if (restored) return;
    restored = true;
    output.write(LEAVE_SCREEN);
    input.setRawMode(false);
    input.pause();
  }

  let controller = null;
  function draw() {
    if (!controller || restored) return;
    const frame = renderTui(controller.state, output.columns || 80, output.rows || 24);
    const lines = frame.split('\n').map((line) => `${line}\x1b[K`);
    output.write(`\x1b[H${lines.join('\r\n')}\x1b[J`);
  }

  function quit() {
    restore();
    process.exit(0);
  }

  function fail(error) {
    restore();
    console.error(error instanceof Error ? error.message : 'TUI berhenti karena kesalahan');
    process.exit(1);
  }

  controller = createController({ env, initialNotice, onChange: draw, exit: quit });

  emitKeypressEvents(input);
  input.setRawMode(true);
  input.resume();
  output.write(ENTER_SCREEN);
  draw();

  input.on('keypress', (str, key) => {
    const mapped = mapKeypress(str, key);
    if (!mapped) return;
    controller.handleKey(mapped).catch(fail);
  });
  output.on('resize', draw);

  const stop = () => {
    controller.quitNow().catch(() => {
      restore();
      process.exit(0);
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.once('uncaughtException', fail);
  process.once('unhandledRejection', fail);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runTui().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Gagal menjalankan TUI');
    process.exit(1);
  });
}
