import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, parseCommand, tokenize } from '../src/lib/args.js';

const schema = {
  crop: { type: 'boolean', alias: 'c' },
  pack: { type: 'string', alias: 'p' },
  res: { type: 'integer', alias: 'r' },
};

test('tokenize memisahkan token dan menjaga kutipan ganda', () => {
  const result = tokenize('--pack "Nama Pack" https://contoh.com/v --res=480');
  assert.equal(result.error, null);
  assert.deepEqual(result.tokens, ['--pack', 'Nama Pack', 'https://contoh.com/v', '--res=480']);
});

test('tokenize menolak kutipan yang tidak ditutup', () => {
  const result = tokenize('--pack "Nama Pack');
  assert.match(result.error, /kutip/);
});

test('tokenize mendukung nilai kosong dalam kutipan', () => {
  assert.deepEqual(tokenize('--pack ""').tokens, ['--pack', '']);
});

test('parseCommand membaca nama perintah tanpa peka huruf besar kecil', () => {
  assert.deepEqual(parseCommand('/PiNg', '/'), { name: 'ping', body: '' });
  assert.deepEqual(parseCommand('/menu  ping', '/'), { name: 'menu', body: 'ping' });
  assert.deepEqual(parseCommand('!ping tes', '!'), { name: 'ping', body: 'tes' });
});

test('parseCommand mengabaikan teks tanpa prefix dan prefix tanpa nama', () => {
  assert.equal(parseCommand('halo /ping', '/'), null);
  assert.equal(parseCommand('/', '/'), null);
  assert.equal(parseCommand('/   ', '/'), null);
  assert.equal(parseCommand('/ ping', '/'), null);
});

test('parseArgs memakai nilai bawaan opsi boolean', () => {
  const result = parseArgs([], schema);
  assert.equal(result.error, null);
  assert.deepEqual(result.args, []);
  assert.deepEqual(result.options, { crop: false });
});

test('parseArgs membaca opsi di tengah argumen', () => {
  const result = parseArgs(['url1', '--res', '480', 'url2'], schema);
  assert.equal(result.error, null);
  assert.deepEqual(result.args, ['url1', 'url2']);
  assert.deepEqual(result.options, { crop: false, res: 480 });
});

test('parseArgs membaca bentuk --x=y dan kutipan', () => {
  const { tokens, error } = tokenize('--pack="Nama Pack" --res=720');
  assert.equal(error, null);
  const result = parseArgs(tokens, schema);
  assert.equal(result.error, null);
  assert.deepEqual(result.options, { crop: false, pack: 'Nama Pack', res: 720 });
});

test('parseArgs membaca alias pendek', () => {
  const result = parseArgs(['-c', '-p', 'Nama Pack', '-r', '480'], schema);
  assert.equal(result.error, null);
  assert.deepEqual(result.options, { crop: true, pack: 'Nama Pack', res: 480 });
});

test('parseArgs menolak opsi tak dikenal', () => {
  const long = parseArgs(['--tidakada'], schema);
  assert.match(long.error, /tidak dikenal/);
  const short = parseArgs(['-z'], schema);
  assert.match(short.error, /tidak dikenal/);
  const emptySchema = parseArgs(['--crop'], {});
  assert.match(emptySchema.error, /tidak dikenal/);
});

test('parseArgs menolak tipe nilai yang salah', () => {
  assert.match(parseArgs(['--res', 'abc'], schema).error, /bilangan bulat/);
  assert.match(parseArgs(['--res', '4.5'], schema).error, /bilangan bulat/);
  assert.match(parseArgs(['--crop=ya'], schema).error, /tidak menerima nilai/);
});

test('parseArgs menolak opsi bernilai tanpa nilai', () => {
  assert.match(parseArgs(['--pack'], schema).error, /membutuhkan nilai/);
  assert.match(parseArgs(['-r'], schema).error, /membutuhkan nilai/);
});

test('parseArgs menghentikan parsing opsi pada token --', () => {
  const result = parseArgs(['--pack', 'Nama', '--', '--crop', '-z', 'sisa'], schema);
  assert.equal(result.error, null);
  assert.deepEqual(result.args, ['--crop', '-z', 'sisa']);
  assert.deepEqual(result.options, { crop: false, pack: 'Nama' });
});

test('parseArgs menolak tipe opsi yang tidak didukung pada skema', () => {
  const result = parseArgs([], { aneh: { type: 'tanggal' } });
  assert.match(result.error, /tidak didukung/);
});
