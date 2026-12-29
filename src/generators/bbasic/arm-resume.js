'use strict';

// DPC+: when an ARM call (254 or 255 written to CALLFUNCTION) ends, the cartridge hands the 6507 a JMP to the line after the call. The cartridge
// sees 13 address lines only, so that JMP goes to the $1xxx copy of the address (gopher2600 does so, and Harmony carts may too); code outside
// bank 1 runs on there in the wrong copy of its addresses, and a jsr then pushes a return address whose high bits name bank 1. A bank-switching
// return (batari Basic's BS_return takes the bank from those bits) then switches to bank 1 and the game runs into a BRK, which starts it again.
// After each such call, a jmp to the next line puts the PC back in its bank's addresses (3 bytes, 3 cycles), assembled only outside bank 1
// ($1000 to $1FFF). Not needed when the next line is a jump or a return already: those leave from the right addresses or go back to the caller's.
// Done on the assembly batari Basic makes (see buildRom in hooks/rom.js): the statements of batari Basic that call the ARM (pfpixel, pfclear and the like) too.
const STORE = /^(\s*)(sta|stx|sty)\s+CALLFUNCTION\s*(;.*)?$/i;
const LOAD = /^\s*(lda|ldx|ldy)\s+#(\$?\w+)\s*(;.*)?$/i;
const LEAVES = /^\s*(rts|jmp|return|goto)\b/i;
const isArmValue = (value) => ['255', '254', '$ff', '$fe'].includes(value.toLowerCase());
const codeLine = (line) => line.trim() !== '' && !/^\s*;/.test(line);
// (A label line between the call and a jump or a return: the line after the call still runs into that jump or return.)
const LABEL = /^[.A-Za-z_][\w.]*\s*(;.*)?$/;

export const anchorArmResumes = (code) => {
  const lines = code.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const store = lines[i].match(STORE);
    if (!store) continue;
    let before = i - 1;
    while (before >= 0 && !codeLine(lines[before])) before--;
    const load = before >= 0 && lines[before].match(LOAD);
    if (!load || load[1].slice(-1).toLowerCase() !== store[2].slice(-1).toLowerCase() || !isArmValue(load[2])) continue;
    let after = i + 1;
    while (after < lines.length && (!codeLine(lines[after]) || LABEL.test(lines[after]))) after++;
    if (after < lines.length && LEAVES.test(lines[after])) continue;
    const indent = store[1] || ' ';
    out.push(`${indent}if * >= $2000`, `${indent}jmp *+3`, `${indent}endif`);
  }
  return out.join('\n');
};
