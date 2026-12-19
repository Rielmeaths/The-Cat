import { withPrefix } from '../lib/text.js';

const USAGE = '/ping';

export default {
  name: 'ping',
  aliases: [],
  description: 'Membalas pong beserta latensi.',
  usage: USAGE,
  example: '/ping',
  options: {},
  rawArgs: false,
  heavy: false,
  async run(ctx) {
    if (ctx.args.length > 0) {
      await ctx.reply(`Gunakan: ${withPrefix(USAGE, ctx.config.prefix)}`);
      return;
    }
    const latency = Math.max(0, Math.round(ctx.now() - ctx.messageTimestampMs));
    await ctx.reply(`pong ${latency} ms`);
  },
};
