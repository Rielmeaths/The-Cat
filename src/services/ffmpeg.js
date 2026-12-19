import { spawn } from 'node:child_process';

const OUTPUT_LIMIT = 2000;
const DEFAULT_TIMEOUT_MS = 60_000;

let chain = Promise.resolve();

// Satu proses eksternal pada satu waktu agar RAM aman di HP.
function exclusive(task) {
  const run = chain.then(task, task);
  chain = run.then(
    () => {},
    () => {},
  );
  return run;
}

export function runProcess(bin, args, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return exclusive(
    () =>
      new Promise((resolve, reject) => {
        const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        let settled = false;

        const finish = (fn, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          fn(value);
        };
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          finish(reject, new Error(`${bin} melewati batas waktu`));
        }, timeoutMs);

        child.stdout.on('data', (chunk) => {
          if (stdout.length < OUTPUT_LIMIT) stdout += chunk;
        });
        child.stderr.on('data', (chunk) => {
          if (stderr.length < OUTPUT_LIMIT) stderr += chunk;
        });
        child.on('error', (error) => finish(reject, error));
        child.on('close', (code) => {
          if (code === 0) finish(resolve, { stdout, stderr });
          else finish(reject, new Error(`${bin} gagal (${code}): ${stderr.trim()}`));
        });
      }),
  );
}

export function runFfmpeg(args, options) {
  return runProcess('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], options);
}

export async function probeDuration(file, options) {
  const { stdout } = await runProcess(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
    options,
  );
  const seconds = Number.parseFloat(stdout.trim());
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}
