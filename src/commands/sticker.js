import { MediaTooLargeError } from '../services/media.js';
import {
  applyStickerMetadata,
  createSticker,
  StickerTooLargeError,
} from '../services/sticker.js';
import { removeTemp, tempPath } from '../lib/tmp.js';
import { withPrefix } from '../lib/text.js';

const USAGE = '/sticker [--crop] [--pack <teks>] [--author <teks>]';
const MAX_INPUT_BYTES = 16 * 1024 * 1024;

function errorMessage(error) {
  if (error instanceof MediaTooLargeError) return 'Media terlalu besar. Maksimal 16 MB.';
  if (error instanceof StickerTooLargeError) {
    return 'Stiker gagal dibuat: ukuran masih melebihi 500 KB.';
  }
  return 'Gagal membuat stiker dari media ini.';
}

export default {
  name: 'sticker',
  aliases: ['stc'],
  description: 'Membuat stiker dari gambar, video, atau GIF.',
  usage: USAGE,
  example: '/sticker --crop --pack "Koleksiku"',
  options: {
    crop: { type: 'boolean', alias: 'c', description: 'Potong memenuhi kanvas' },
    pack: { type: 'string', description: 'Nama pack stiker' },
    author: { type: 'string', description: 'Nama author stiker' },
  },
  rawArgs: false,
  heavy: false,
  async run(ctx) {
    if (ctx.args.length > 0) {
      await ctx.reply(`Gunakan: ${withPrefix(USAGE, ctx.config.prefix)}`);
      return;
    }

    const inputPath = tempPath('input');
    const stickerPath = tempPath('webp');
    const finalPath = tempPath('webp');
    try {
      const media = await ctx.getMedia({ path: inputPath, maxBytes: MAX_INPUT_BYTES });
      if (!media) {
        await ctx.reply(`Gunakan: ${withPrefix(USAGE, ctx.config.prefix)}`);
        return;
      }

      const result = await createSticker({
        inputPath,
        outputPath: stickerPath,
        crop: ctx.options.crop,
        animated: media.kind !== 'image',
      });

      const pack = ctx.options.pack ?? ctx.config.stickerPack;
      const author = ctx.options.author ?? ctx.config.stickerAuthor;
      const withMetadata = await applyStickerMetadata({
        inputPath: stickerPath,
        outputPath: finalPath,
        pack,
        author,
      });
      if (!withMetadata && ctx.logger) {
        ctx.logger.warn(
          { command: 'sticker', status: 'metadata_skip' },
          'Metadata stiker tidak dipasang',
        );
      }

      await ctx.sendSticker(withMetadata ? finalPath : stickerPath);
      if (result.truncated) await ctx.reply('Video dipotong menjadi 8 detik.');
    } catch (error) {
      await ctx.reply(errorMessage(error));
    } finally {
      await removeTemp(inputPath);
      await removeTemp(stickerPath);
      await removeTemp(finalPath);
    }
  },
};
