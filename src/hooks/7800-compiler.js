'use strict';

// Compiles a 7800basic program into an Atari 7800 ROM (.a78) with the 7800basic toolchain in
// public/7800basic (see tools/7800basic/install.js): the steps of 7800basic.sh, each tool run
// through the same WASI runner as batari Basic's (hooks/wasi-runner.js), in one work folder ('.')
// the tools share, with the 7800basic folder (its includes) beside it.
import {runWasi} from './wasi-runner';
import {copyChipTables} from '../utils/bankset-7800';

const BASIC_DIR = '/b7800';
const tool = (name) => `7800basic/${name}.wasm`;

let includesPromise = null;
const getIncludes = () => {
  if (!includesPromise) {
    includesPromise = fetch('7800basic/includes-manifest.json').then((response) => {
      if (!response.ok) throw new Error(`7800basic includes not found (${response.status})`);
      return response.json();
    }).catch((error) => {
      includesPromise = null;
      throw error;
    });
  }
  return includesPromise;
};

// The runner's preopens take files as byte strings (one character a byte).
const toByteString = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode.apply(null, bytes.subarray(at, Math.min(bytes.length, at + 0x8000)));
  }
  return text;
};

// The work folder after a tool ran, as the next tool gets it.
const workFolderOf = (result) => {
  const work = {};
  Object.entries(result.rawFiles).forEach(([path, bytes]) => {
    if (path.startsWith('./')) work[path.slice(2)] = toByteString(bytes);
  });
  return work;
};

const ROOM_LINE = /bytes (of ROM space )?left/;
const lastLines = (text, count) => text.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim()).slice(-count);

// 7800basic and its preprocessor report a problem as "(line) message" or "... line N ..."; DASM as
// "file (line): error: message" (7800filter keeps those).
const compileError = (stage, text) => {
  const error = new Error(`${stage}\n${lastLines(text, 12).join('\n')}`);
  error.errors = [];
  return error;
};

/**
 * Runs the 7800basic toolchain.
 * @param {string} source The 7800basic program.
 * @param {Object<string, Uint8Array>} files Files the program includes (incgraphic's PNGs), by name.
 * @param {function(string, string=)} log Called with each line for the build log (and its level).
 * @param {!Array<{source: string, bin: string, asm: string, pages: ?{length: number, names: !Array<string>}}>=} packs Graphics to keep
 *     packed (generators/b7800/background.js characterGraphics, b7800/pictures.js): each a separate program (set dumpgraphics) whose
 *     graphics block 7800basic writes out first, put in the work folder as bin (the block, which the program packs with inccompress) and
 *     asm (its labels, at the place it is unpacked to); with pages, as a file for each page of the block (names), its first length bytes
 *     (a packed picture, unpacked a page at a time beside the others in the same pages).
 * @param {string=} headerName The game's name in the .a78 header (hooks/rom-7800.js headerName7800Of); '' keeps 7800header's.
 * @return {Promise<{output: Uint8Array, bin: Uint8Array, symbols: string, list: string, asm: string}>}
 */
export const compile7800basic = async (source, files, log, packs = [], headerName = '') => {
  const say = (text, level = 'info') => {
    if (log) log(text, level);
  };
  const includes = await getIncludes();
  const started = performance.now();
  const name = 'game.bas';
  let work = {[name]: source};
  Object.entries(files || {}).forEach(([fileName, bytes]) => {
    work[fileName] = toByteString(bytes);
  });
  const run = (program, args, stdin = '') => runWasi(tool(program), args, stdin, {'.': work, [BASIC_DIR]: includes}, say);

  // (The packed graphics' blocks: 7800basic writes each out as dump_gfx_00.bin and dump_gfx_00.asm.)
  for (const pack of packs || []) {
    const dumpWork = {[name]: pack.source};
    Object.entries(files || {}).forEach(([fileName, bytes]) => {
      dumpWork[fileName] = toByteString(bytes);
    });
    const dumpPre = await runWasi(tool('7800preprocess'), [], pack.source, {}, say);
    if (dumpPre.exitCode !== 0) throw compileError('Errors while preprocessing a packed graphic.', dumpPre.stdout + dumpPre.stderr);
    dumpWork[`${name}.pre`] = dumpPre.stdout;
    const dump = await runWasi(tool('7800basic'), ['-i', BASIC_DIR, '-b', name, '-p', `${name}.pre`], '',
        {'.': dumpWork, [BASIC_DIR]: includes}, () => {});
    const bin = dump.rawFiles['./dump_gfx_00.bin'];
    const labels = dump.rawFiles['./dump_gfx_00.asm'];
    if (dump.exitCode !== 0 || !bin || !labels) throw compileError('Errors while writing out a packed graphic.', dump.stdout + dump.stderr);
    if (pack.pages) {
      pack.pages.names.forEach((pageName, p) => {
        work[pageName] = toByteString(bin.subarray(p * 256, p * 256 + pack.pages.length));
      });
    } else {
      work[pack.bin] = toByteString(bin);
    }
    work[pack.asm] = toByteString(labels);
  }

  const pre = await runWasi(tool('7800preprocess'), [], source, {}, say);
  if (pre.exitCode !== 0) throw compileError('Errors while preprocessing.', pre.stdout + pre.stderr);
  work[`${name}.pre`] = pre.stdout;

  const basic = await run('7800basic', ['-i', BASIC_DIR, '-b', name, '-p', `${name}.pre`]);
  const basicText = basic.stdout + basic.stderr;
  if (basic.exitCode !== 0) throw compileError('Errors while compiling.', basicText);
  lastLines(basicText, 40).forEach((line) => say(line));
  work = workFolderOf(basic);
  delete work[`${name}.pre`];

  const post = await run('7800postprocess', ['-i', BASIC_DIR]);
  if (post.exitCode !== 0) throw compileError('Errors while postprocessing.', post.stdout + post.stderr);
  const asm = post.stdout;
  work[`${name}.asm`] = asm;

  // A bankset ROM (set bankset on) has a second ROM assembled first; its symbols go to the main one.
  const bankset = work['banksetrom.asm'] !== undefined;
  let banksetBin = null;
  let banksetList = '';
  if (bankset) {
    const banksetDasm = await run('dasm', [`${BASIC_DIR}/includes/banksetskeleton.asm`, `-I${BASIC_DIR}/includes`, '-f3',
      '-lbanksetrom.list.txt', '-p20', '-sbanksetrom.symbol.txt', '-obanksetrom.bin']);
    const raw = banksetDasm.rawFiles['./banksetrom.bin'];
    if (!raw) {
      const filtered = await runWasi(tool('7800filter'), [], banksetDasm.stdout, {}, say);
      throw compileError('Errors while assembling the bankset ROM.', filtered.stdout + banksetDasm.stderr);
    }
    banksetBin = raw.slice();
    work = workFolderOf(banksetDasm);
    banksetList = work['banksetrom.list.txt'] || '';
    const symbols = await run('banksetsymbols', []);
    work = workFolderOf(symbols);
  }

  const dasm = await run('dasm', [`${name}.asm`, `-I${BASIC_DIR}/includes`, '-f3', `-l${name}.list.txt`, '-p20',
    `-s${name}.symbol.txt`, `-o${name}.bin`]);
  const filtered = await runWasi(tool('7800filter'), [], dasm.stdout, {}, say);
  const dasmText = filtered.stdout + dasm.stderr;
  if (!dasm.rawFiles[`./${name}.bin`] || dasm.exitCode !== 0) {
    // (With the symbols DASM wrote, which a build out of room in bank 1 moves code by: see hooks/rom-7800.js.)
    const error = compileError('Errors while assembling.', dasmText);
    const symbols = dasm.rawFiles[`./${name}.symbol.txt`];
    error.symbols = symbols ? toByteString(symbols) : '';
    error.buildText = dasmText;
    throw error;
  }
  // (Every line telling the room left, a bank's each, then the last lines: a size with many banks has more than those.)
  const roomLines = lastLines(dasmText, 1000).filter((line) => ROOM_LINE.test(line));
  [...roomLines, ...lastLines(dasmText, 6).filter((line) => !ROOM_LINE.test(line))].forEach((line) => say(line));
  work = workFolderOf(dasm);

  const sign = await run('7800sign', ['-w', `${name}.bin`]);
  if (sign.exitCode !== 0) throw compileError('Errors while signing the ROM.', sign.stdout + sign.stderr);
  work = workFolderOf(sign);
  if (banksetBin) {
    // (The tables the graphics chip reads too, copied to the same place in the graphics half: see utils/bankset-7800.js.)
    const main = Uint8Array.from(work[`${name}.bin`], (character) => character.charCodeAt(0));
    try {
      banksetBin = copyChipTables(main, banksetBin, work[`${name}.symbol.txt`], banksetList);
    } catch (e) {
      throw compileError(e.message, '');
    }
    work[`${name}.bin`] += toByteString(banksetBin);
  }

  // (The game's name in the header: a command of the file 7800header reads, after the ones 7800basic wrote.)
  if (headerName) work['a78info.cfg'] = `${(work['a78info.cfg'] || '').replace(/\n?$/, '\n')}name ${headerName}\n`;
  const header = await run('7800header', ['-o', '-f', 'a78info.cfg', `${name}.bin`]);
  const a78 = header.rawFiles[`./${name}.a78`];
  if (!a78) throw compileError('Errors while adding the .a78 header.', header.stdout + header.stderr);
  const finalWork = workFolderOf(header);

  const bytesOf = (text) => Uint8Array.from(text, (character) => character.charCodeAt(0));
  say(`Built a ${a78.length}-byte .a78 in ${Math.round(performance.now() - started)} ms.`);
  return {
    output: a78.slice(),
    bin: bytesOf(finalWork[`${name}.bin`] || ''),
    symbols: finalWork[`${name}.symbol.txt`] || '',
    list: finalWork[`${name}.list.txt`] || '',
    asm,
  };
};
