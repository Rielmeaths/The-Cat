import pino from 'pino';
import { startBot } from './bot.js';
import { loadConfig } from './config.js';

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const logger = pino({ level: config.logLevel, base: undefined });
  let bot = null;
  let shuttingDown = false;

  async function shutdown(code) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ status: 'shutdown' }, 'Menghentikan bot');
    try {
      if (bot) await bot.stop();
    } catch {
      logger.error({ status: 'shutdown_error' }, 'Gagal menghentikan bot');
    }
    process.exit(code);
  }

  process.once('SIGINT', () => {
    shutdown(0);
  });
  process.once('SIGTERM', () => {
    shutdown(0);
  });

  try {
    bot = await startBot({
      config,
      logger,
      onStatus: (event) => {
        if (event.state === 'fatal') shutdown(1);
      },
    });
  } catch {
    process.exit(1);
  }
}

main().catch(() => {
  console.error('Gagal menjalankan bot');
  process.exit(1);
});
