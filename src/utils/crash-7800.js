'use strict';

// What a crash of a second console game in the preview means, in the words of its 7800basic program. 7800basic's crash screens: a BRK
// (the program ran into bytes that are not code) turns the screen yellow, the stack running into the canary byte (more gosubs than
// returns, or a subroutine that calls itself) turns it red, and both stop the CPU with a KIL opcode. The emulator (tools/js7800,
// the worker's 'crash' message) reports where the CPU stopped, the stack pointer and what the CPU sees of the memory; describeCrash7800
// tells the screens apart by the canary byte and the IRQ handler (the build's symbols), finds the program's lines in the build's listing
// (dasm -l) and says what crashed, where, and what called it. (The background color would tell them apart too, but MARIA's registers
// cannot be read.) A stack that runs over within a frame wraps round into MARIA's registers ($100 to $13F mirror them) before the
// check, which runs once a frame: then the screen goes wrong without a crash screen, as on a console.
// Kept free of imports: tests/js7800/crash.cjs loads this file as it is.

// The listing's instructions and data, each {cpu, length, bytes, line, text, source}: cpu where the CPU sees it (by the ORG and RORG
// lines before it), length its bytes (a line shows up to 4, with a * when it has more: then it runs to the next line's address), bytes
// the ones it shows, line and text the 7800basic line it was made from (the last ";;line N;;" mark before it, 0 before the first),
// source the file it is in: the program's (the listing's first) or one of 7800basic's includes.
export const listingCode7800 = (list) => {
  const rows = [];
  let org = 0;
  let rorg = 0;
  let line = 0;
  let text = '';
  let main = null;
  let source = '';
  String(list || '').split(/\r?\n/).forEach((row) => {
    const file = /^-+ FILE (\S+)/.exec(row);
    if (file) {
      source = file[1];
      if (main === null) main = source;
      return;
    }
    const match = /^\s*\d+\s+(U?)([0-9a-fA-F]+)(?:\s+\?\?\?\?)?(?:[\t ]+((?:[0-9a-fA-F]{2} ){0,3}[0-9a-fA-F]{2})(\*?) ?\t)?/.exec(row);
    if (!match || match[1]) return;
    const at = parseInt(match[2], 16);
    // (A line of a part the assembler left out, marked "-" after its address, places nothing.)
    if (/^\s*\d+\s+[0-9a-fA-F]+(?:\s+\?\?\?\?)?\s+-\s/.test(row)) return;
    const mark = /;;line (\d+);;\s?(.*)$/.exec(row);
    if (mark) {
      line = Number(mark[1]);
      text = mark[2].trim();
    }
    const orgMatch = /\s(ORG|RORG)\s+\$([0-9a-fA-F]+)/.exec(row);
    if (orgMatch && orgMatch[1] === 'ORG') {
      org = parseInt(orgMatch[2], 16);
      rorg = org;
    } else if (orgMatch) {
      org = at;
      rorg = parseInt(orgMatch[2], 16);
    }
    rows.push({at, cpu: (rorg + at - org) & 0xFFFF, bytes: match[3] ? match[3].split(' ').map((pair) => parseInt(pair, 16)) : [],
      more: match[4] === '*', line, text, source: source === main ? '' : source});
  });
  const code = [];
  rows.forEach((row, i) => {
    if (!row.bytes.length) return;
    const next = rows.slice(i + 1).find((other) => other.at !== row.at);
    const length = row.more && next && next.at > row.at ? next.at - row.at : row.bytes.length;
    code.push({cpu: row.cpu, length, bytes: row.bytes, line: row.line, text: row.text, source: row.source});
  });
  return code;
};

// The listed instruction or data the CPU address is in, of the banks the memory shows (a bank's bytes must be the ones the CPU sees
// there), or null.
const codeAt = (code, memory, address) => code.find((item) => address >= item.cpu && address < item.cpu + item.length &&
  item.bytes.every((byte, i) => memory[(item.cpu + i) & 0xFFFF] === byte)) || null;

const hex4 = (n) => '$' + (n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
const where = (item, address) => {
  if (item && item.source) return `${hex4(address)}, in 7800basic's ${item.source}`;
  return item && item.line ? `${hex4(address)}, line ${item.line} of the 7800basic program (${item.text})` : hex4(address);
};

// A symbol's address in the build's symbols (dasm -s), or null.
const symbolOf = (symbols, name) => {
  const match = new RegExp(`^${name}\\s+([0-9a-fA-F]{4})\\s`, 'm').exec(String(symbols || ''));
  return match ? parseInt(match[1], 16) : null;
};

// The subroutine calls on the stack, the latest first: each a pair of bytes that is the return address of a jsr the listing has
// (the call's line), skipping the bytes that are not.
const callsOn = (code, memory, s) => {
  const calls = [];
  for (let at = 0x100 + ((s + 1) & 0xFF); at < 0x1FF; at++) {
    const back = ((memory[at + 1] << 8) | memory[at]) - 2;
    if (memory[back & 0xFFFF] !== 0x20) continue;
    const item = codeAt(code, memory, back & 0xFFFF);
    if (!item || item.cpu !== (back & 0xFFFF)) continue;
    if (!item.source) calls.push(item);
    at++;
  }
  return calls;
};

const crashText = (crash, list, symbols) => {
  const memory = new Uint8Array(crash.memory);
  const code = listingCode7800(list);
  // (The canary is a byte 7800basic keeps at 0, below the stack's room; the IRQ handler is where a BRK goes, and ends on the KIL.)
  const canary = symbolOf(symbols, 'canary');
  const irq = symbolOf(symbols, 'IRQ');
  const screen = canary !== null && memory[canary] ? 'canary' : irq !== null && crash.pc >= irq && crash.pc < irq + 0x40 ? 'break' : '';
  const calls = callsOn(code, memory, crash.s);
  const from = (items) => items.slice(0, 4).map((item) => `line ${item.line} (${item.text})`).join(', then ');
  const at = `The game crashed at frame ${crash.frame}`;
  if (screen === 'break') {
    // (The BRK pushed the program counter past it and the flags: the stack's first byte is the flags, the next two the address.)
    const top = 0x100 + ((crash.s + 1) & 0xFF);
    const brk = (((memory[top + 2] << 8) | memory[top + 1]) - 2) & 0xFFFF;
    const rest = callsOn(code, memory, (crash.s + 3) & 0xFF);
    return `${at}: the yellow screen. The program ran into bytes that are not code (a BRK at ` +
      `${where(codeAt(code, memory, brk), brk)})` + (rest.length ? `, in a subroutine called from ${from(rest)}.` : '.') +
      ' A return without its gosub, a goto into data, or an asm block can do this.';
  }
  if (screen === 'canary') {
    // (The calls that fill the stack: the one that is there most often.)
    const counts = new Map();
    calls.forEach((item) => counts.set(item, (counts.get(item) || 0) + 1));
    const [most, times] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [null, 0];
    return `${at}: the red screen. The stack ran over: more gosubs than returns, or a subroutine that calls itself` +
      (most ? `. The stack is mostly the call in line ${most.line} (${most.text}), ${times} times.` : '.');
  }
  return `${at}: the CPU stopped on a KIL opcode at ${where(codeAt(code, memory, crash.pc), crash.pc)}` +
    (calls.length ? `, called from ${from(calls)}.` : '.');
};

// The build log's text for a crash (the worker's message: frame, pc, s, memory as an ArrayBuffer or byte array), from the listing and
// the symbols of the ROM that crashed.
export const describeCrash7800 = (crash, list, symbols) => {
  const text = crashText(crash, list, symbols);
  // (The 7800basic program's lines, as the Generated tab numbers them.)
  return /\bline \d+/.test(text) ? `${text} The line numbers are the Generated tab's.` : text;
};
