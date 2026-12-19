import { withPrefix } from '../lib/text.js';

const USAGE = '/menu [perintah]';

const TYPE_LABELS = {
  boolean: 'flag',
  string: 'teks',
  integer: 'bilangan bulat',
};

function formatOptions(options) {
  const entries = Object.entries(options ?? {});
  if (entries.length === 0) return ['Opsi: tidak ada'];
  const lines = ['Opsi:'];
  for (const [name, def] of entries) {
    const names = [`--${name}${def.type === 'boolean' ? '' : ' <nilai>'}`];
    if (def.alias) names.push(`-${def.alias}`);
    const description = def.description || '-';
    const typeLabel = TYPE_LABELS[def.type] ?? def.type;
    lines.push(`- ${names.join(', ')}: ${description} (${typeLabel})`);
  }
  return lines;
}

function formatList(ctx) {
  const lines = [ctx.config.botName, '', 'Daftar perintah:'];
  for (const command of ctx.commands) {
    lines.push(`- ${withPrefix(command.usage, ctx.config.prefix)}: ${command.description}`);
  }
  lines.push('', `Ketik ${ctx.config.prefix}menu <perintah> untuk detail.`);
  return lines.join('\n');
}

function formatDetail(ctx, command) {
  const lines = [
    `Perintah: ${command.name}`,
    `Deskripsi: ${command.description}`,
    `Penggunaan: ${withPrefix(command.usage, ctx.config.prefix)}`,
  ];
  if (command.aliases.length > 0) {
    const aliases = command.aliases.map((alias) => `${ctx.config.prefix}${alias}`);
    lines.push(`Alias: ${aliases.join(', ')}`);
  }
  lines.push(...formatOptions(command.options));
  lines.push(`Contoh: ${withPrefix(command.example ?? command.usage, ctx.config.prefix)}`);
  return lines.join('\n');
}

function findCommand(ctx, rawQuery) {
  let query = rawQuery;
  if (query.startsWith(ctx.config.prefix)) {
    query = query.slice(ctx.config.prefix.length);
  }
  const normalized = query.toLowerCase();
  return ctx.commands.find(
    (command) => command.name === normalized || command.aliases.includes(normalized),
  );
}

export default {
  name: 'menu',
  aliases: [],
  description: 'Menampilkan daftar perintah atau detail satu perintah.',
  usage: USAGE,
  example: '/menu ping',
  options: {},
  rawArgs: false,
  heavy: false,
  async run(ctx) {
    if (ctx.args.length > 1) {
      await ctx.reply(`Gunakan: ${withPrefix(USAGE, ctx.config.prefix)}`);
      return;
    }
    if (ctx.args.length === 0) {
      await ctx.reply(formatList(ctx));
      return;
    }
    const command = findCommand(ctx, ctx.args[0]);
    if (!command) {
      await ctx.reply('Perintah tidak ditemukan.');
      return;
    }
    await ctx.reply(formatDetail(ctx, command));
  },
};
