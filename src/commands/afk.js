const USAGE = '/afk [alasan]';
const MAX_REASON_LENGTH = 200;

export default {
  name: 'afk',
  aliases: [],
  description: 'Menandai status AFK dengan alasan opsional.',
  usage: USAGE,
  example: '/afk istirahat',
  options: {},
  rawArgs: true,
  heavy: false,
  async run(ctx) {
    const reason = ctx.args.trim().slice(0, MAX_REASON_LENGTH);
    ctx.afk.set(ctx.senderId, reason, ctx.now());
    await ctx.reply(reason ? `Status AFK telah aktif, dengan alasan ${reason}` : 'Status AFK telah aktif.');
  },
};
