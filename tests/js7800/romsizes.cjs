// Builds 7800basic programs again at every ROM size, outside the app, with the app's 7800basic tools (public/7800basic) run by wasmtime,
// the steps of src/hooks/7800-compiler.js. Takes folders tests/browser/dump7800.cjs made (each a game.bas and its PNGs); prints one line a
// program and size: OK or FAIL, with 7800basic's "bytes of ROM space left" lines and the first assembler error.
// usage: node tests/js7800/romsizes.cjs <dump folder> [size,size,...] [name]  (with a name, that program only; the last build's files stay in
// <temp>/romsizes7800/work; with A78OUT set, the ROMs too: see build)
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');
const P = require('../lib/paths.cjs');

const SIZES = ['16k', '32k', '32kRAM', '48k', '128k', '128kRAM', '128kBANKRAM', '144k', '256k', '256kRAM', '256kBANKRAM', '272k', '512k',
  '512kRAM', '512kBANKRAM', '528k'];
const TOOLS = P.REPO + 'public/7800basic/';
const root = path.join(os.tmpdir(), 'romsizes7800');
const basicDir = path.join(root, 'b7800');
// (The includes, from the app's manifest: byte strings by name.)
if (!fs.existsSync(path.join(basicDir, 'includes'))) {
  const manifest = JSON.parse(fs.readFileSync(TOOLS + 'includes-manifest.json', 'utf8'));
  Object.entries(manifest).forEach(([name, text]) => {
    const file = path.join(basicDir, name);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, Buffer.from(text, 'latin1'));
  });
}
const run = (work, tool, args, input) => {
  const result = spawnSync('wasmtime', ['run', '--dir', '.', '--dir', `${basicDir}::/b7800`, TOOLS + tool + '.wasm', ...args],
      {cwd: work, input: input === undefined ? '' : Buffer.from(input, 'latin1'), maxBuffer: 1 << 26});
  return {code: result.status, out: (result.stdout || Buffer.alloc(0)).toString('latin1'), err: (result.stderr || Buffer.alloc(0)).toString('latin1')};
};
const build = (dir, size) => {
  const work = path.join(root, 'work');
  fs.rmSync(work, {recursive: true, force: true});
  fs.mkdirSync(work, {recursive: true});
  fs.cpSync(dir, work, {recursive: true});
  const source = fs.readFileSync(path.join(work, 'game.bas'), 'latin1');
  const sized = /^\s*set romsize /m.test(source) ? source.replace(/^(\s*)set romsize \S+/m, `$1set romsize ${size}`) : ` set romsize ${size}\n${source}`;
  // A program made for a banked size has a bank line for the last bank, before its graphics (the last bank line; those before it are
  // the title's pages in separate banks, from bank 2): move it to the last bank of this size.
  const lastBank = parseInt(size, 10) > 48 ? parseInt(size, 10) / 16 : null;
  const bankLines = [...sized.matchAll(/^(\s*)bank \d+\s*$/gm)];
  const last = bankLines[bankLines.length - 1];
  const banked = lastBank && last ? sized.slice(0, last.index) + `${last[1]}bank ${lastBank}` + sized.slice(last.index + last[0].length) : sized;
  fs.writeFileSync(path.join(work, 'game.bas'), banked, 'latin1');
  const pre = run(work, '7800preprocess', [], banked);
  if (pre.code !== 0) return {ok: false, text: pre.out + pre.err};
  fs.writeFileSync(path.join(work, 'game.bas.pre'), pre.out, 'latin1');
  const basic = run(work, '7800basic', ['-i', '/b7800', '-b', 'game.bas', '-p', 'game.bas.pre']);
  if (basic.code !== 0) return {ok: false, text: basic.out + basic.err};
  const post = run(work, '7800postprocess', ['-i', '/b7800']);
  if (post.code !== 0) return {ok: false, text: post.out + post.err};
  fs.writeFileSync(path.join(work, 'game.bas.asm'), post.out, 'latin1');
  const dasm = run(work, 'dasm', ['game.bas.asm', '-I/b7800/includes', '-f3', '-lgame.bas.list.txt', '-p20', '-sgame.bas.symbol.txt',
    '-ogame.bas.bin']);
  const filtered = run(work, '7800filter', [], dasm.out);
  const text = basic.out + basic.err + filtered.out + dasm.err;
  const ok = dasm.code === 0 && fs.existsSync(path.join(work, 'game.bas.bin'));
  // (With A78OUT, a folder: the ROM signed and with its header, as A78OUT/<program>_<size>.a78, for tests/js7800/framepng.cjs.)
  if (ok && process.env.A78OUT) {
    run(work, '7800sign', ['-w', 'game.bas.bin']);
    run(work, '7800header', ['-o', '-f', 'a78info.cfg', 'game.bas.bin']);
    fs.mkdirSync(process.env.A78OUT, {recursive: true});
    fs.copyFileSync(path.join(work, 'game.bas.a78'), path.join(process.env.A78OUT, `${path.basename(dir)}_${size}.a78`));
  }
  return {ok, text};
};
const dump = process.argv[2];
const sizes = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : SIZES;
fs.readdirSync(dump).filter((name) => fs.existsSync(path.join(dump, name, 'game.bas')) && (!process.argv[4] || name === process.argv[4])).forEach((name) => {
  sizes.forEach((size) => {
    const {ok, text} = build(path.join(dump, name), size);
    const left = (text.match(/-?\d+ bytes of ROM space left[^\n]*/g) || []).map((line) => line.replace(/ bytes of ROM space left (in )?(the )?/, ' ')).join('; ');
    const error = ok ? '' : ' | ' + ((text.match(/[^\n]*error[^\n]*/i) || [text.trim().split('\n').pop()])[0]).trim();
    console.log(`${name} ${size} ${ok ? 'OK' : 'FAIL'} ${left}${error}`);
    // (SPACE=1: every line 7800basic tells the room left in, as the app's ROM space panel reads them.)
    if (process.env.SPACE) (text.match(/[^\n]*(bytes (of ROM space )?left|zone memory|stack allowance)[^\n]*/g) || []).forEach((line) => console.log('  ' + line.trim()));
  });
});
