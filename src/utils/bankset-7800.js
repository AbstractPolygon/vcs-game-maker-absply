'use strict';

// Banksets on the Atari 7800 (the ROM Options checkbox, 7800basic's set bankset on): the ROM is two halves at the same addresses, the
// program's, which only the CPU reads, and the graphics', which only the graphics chip reads. The tables the graphics chip reads from ROM
// that the program reads too (the maps, the text's lines: see chipTables in generators/b7800.js) are gathered at the start of the program,
// between the labels _chipstart and _chipend_; after the build (hooks/7800-compiler.js) their bytes are copied from the program's half to
// the same place in the graphics half, so both read them at one address.

// The ROM's first address in its file: a ROM of up to 48K is one piece that ends at $FFFF; a bigger one is banks, the first (where the
// program starts) at $8000.
const baseOf = (length) => (length <= 0xC000 ? 0x10000 - length : 0x8000);

// The places in the file the graphics half's listing (dasm -l) puts bytes at, [from, to) each: a line with bytes runs to the next line's
// address (a line shows its first 4 bytes, and a * when it has more). A line is its number, its address, and then its bytes (up to 4 pairs
// of hex digits, ended by a tab, or by a space and a tab: dasm pads 3 bytes so) before its source text.
export const listedRanges = (list, length) => {
  const base = baseOf(length);
  const lines = String(list || '').split(/\r?\n/).map((line) => {
    const match = /^\s*\d+\s+(U?)([0-9a-fA-F]+)(?:[\t ]+((?:[0-9a-fA-F]{2} ){0,3}[0-9a-fA-F]{2})(\*?) ?\t)?/.exec(line);
    if (!match || match[1]) return null;
    return {address: parseInt(match[2], 16), bytes: match[3] ? match[3].split(' ').length : 0, more: match[4] === '*'};
  }).filter(Boolean);
  const ranges = [];
  lines.forEach((line, i) => {
    if (!line.bytes) return;
    const next = lines.slice(i + 1).find((other) => other.address !== line.address);
    const end = line.more && next && next.address > line.address ? next.address : line.address + line.bytes;
    ranges.push([line.address - base, end - base]);
  });
  return ranges;
};

// The graphics half (chip, the bytes of its file) with the tables copied in from the program's (main), by the main ROM's symbols (dasm -s
// text). chipList: the graphics half's listing. Throws when the graphics half has bytes where the tables go (a program so big that its
// start reaches the graphics). Returns chip as it is when the program has no such tables.
export const copyChipTables = (main, chip, symbols, chipList) => {
  const symbol = (name) => {
    const match = new RegExp(`^${name}\\s+([0-9a-fA-F]+)`, 'm').exec(String(symbols || ''));
    return match ? parseInt(match[1], 16) : null;
  };
  const start = symbol('_chipstart');
  const end = symbol('_chipend_');
  if (start === null || end === null || end <= start) return chip;
  const base = baseOf(main.length);
  const [from, to] = [start - base, end - base];
  if (from < 0 || to > chip.length || main.length !== chip.length) {
    throw new Error(`With banksets the maps and the text's lines could not be copied to the graphics half ($${start.toString(16)}).`);
  }
  // (Its first byte is a 0 the graphics half puts there only so the assembler keeps its start: the tables can have it.)
  const taken = listedRanges(chipList, chip.length).filter(([a, b]) => a < to && b > from && !(a === 0 && b === 1));
  if (taken.length) {
    throw new Error('With banksets the maps and the text\'s lines go at the start of the program, and the graphics half has graphics ' +
      `there ($${(taken[0][0] + base).toString(16).toUpperCase()}): make the graphics or the program smaller, or turn Banksets off.`);
  }
  const out = chip.slice();
  out.set(main.subarray(from, to), from);
  return out;
};
