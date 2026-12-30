'use strict';

// Program code in the banks after bank 1 on the second console (asked 2026-12-28). A bankswitched size has the program in bank 1, 16K at
// $8000 that the other banks switch with; when it does not fit, the build makes the program again with the codeBanks option (see
// generators/b7800.js finish: the routines that may move between _cbmove_s and _cbmove_e, the tables between _cbtab_s and _cbtab_e,
// and the tables the screen reads at the start, between _chipstart and _chipend_), and this moves routines out to free banks:
// - The routines are cut at their labels into pieces. A piece goes with the pieces it jumps to, reads or calls with jsr, and with the
//   next one when it runs on into it; a basic gosub can cross banks (7800basic's gosub X bankN) when everything the routine called
//   reaches ends in a plain return, which goes back to the caller's bank. Pieces held to bank 1's main program stay there.
// - The tables the screen and 7800basic's frame work read (the chip tables) are read while any bank is in: each code bank has a copy at
//   the same address. The other tables go where their readers are: in bank 1 when code there reads them, and copied (with new names)
//   only to the banks whose code reads them.
// - At 144k, 272k and 528k bank 1 is always there (at $4000): no tables are copied, and code in another bank calls bank 1 directly,
//   except code there that switches banks (it would come back to the wrong one).

const LABEL = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TOKEN = /(?<![\w$%.])\.?[A-Za-z_][A-Za-z0-9_]*/g;
const BRANCHES = new Set(['bcc', 'bcs', 'beq', 'bne', 'bmi', 'bpl', 'bvc', 'bvs']);
// (The bytes of a gosub to another bank, more than a local one: the return address, the banks and the jump to BS_jsr.)
const FAR_CALL_BYTES = 32;
const BANK_BYTES = 16384;
const MARGIN = 256;

export const romAt4k7800 = (romSize) => /^(144|272|528)k/.test(String(romSize || ''));

const nameOf = (token) => token.replace(/^\./, '');
const tableNameOf = (name) => name.replace(/_(length|lo|hi)$/, '');

// The symbols of the build: name -> address (a basic label is .name, listed as 0.name).
export const symbolMap7800 = (symbols) => {
  const map = new Map();
  String(symbols || '').split(/\r?\n/).forEach((line) => {
    const match = /^(?:0\.)?\.?([A-Za-z_]\w*)\s+([0-9a-fA-F]+)\b/.exec(line);
    if (match && !map.has(match[1])) map.set(match[1], parseInt(match[2], 16));
  });
  return map;
};

// Each line: whether it is in an asm block (asm) or a data block (data) before it, and its kind.
const scan = (lines) => {
  let asm = false;
  let data = false;
  return lines.map((raw) => {
    const text = raw.trim();
    const before = {asm, data};
    let kind;
    if (data) {
      kind = raw === 'end' ? 'dataEnd' : 'data';
      if (raw === 'end') data = false;
    } else if (!asm && text === 'asm') {
      kind = 'asmOpen';
      asm = true;
    } else if (asm && raw === 'end') {
      kind = 'asmEnd';
      asm = false;
    } else if (!asm && /^(data|alphadata)\s+\w+/.test(text)) {
      kind = 'dataOpen';
      data = true;
    } else if (raw && raw[0] !== ' ' && LABEL.test(raw) && raw !== 'end') {
      kind = 'label';
    } else {
      kind = text ? 'code' : 'blank';
    }
    return {raw, text, kind, asm: before.asm, data: before.data};
  });
};

// The names a line refers to, without its comment and its strings.
const tokensOf = (line, asm) => {
  let text = line.text;
  if (asm) text = text.replace(/;.*$/, '');
  else if (/^rem\b/.test(text)) return [];
  text = text.replace(/"[^"]*"|'[^']*'/g, ' ');
  return [...text.matchAll(TOKEN)].map((m) => nameOf(m[0]));
};

// What a code line does: the names it refers to ({name, how: 'gosub' | 'call' | 'jump' | 'ref'}), whether it returns with rts (which a
// gosub from another bank cannot come back by: rts), whether it leaves in a way no call from another bank comes back from (bad: rti, a
// jump through a pointer, return otherbank, pop), and whether it always leaves (exits).
const lineUse = (line) => {
  const uses = [];
  let rts = false;
  let bad = false;
  let exits = false;
  if (line.asm) {
    const tokens = tokensOf(line, true);
    const op = (tokens[0] || '').toLowerCase();
    const rest = tokens.slice(1);
    if (op === 'rts' || op === 'rti') {
      if (op === 'rts') rts = true;
      else bad = true;
      exits = true;
    } else if (op === 'jmp') {
      exits = true;
      if (/\(/.test(line.text.replace(/;.*$/, ''))) bad = true;
      rest.forEach((name) => uses.push({name, how: 'jump'}));
    } else if (op === 'jsr') {
      rest.forEach((name) => uses.push({name, how: 'call'}));
    } else {
      rest.forEach((name) => uses.push({name, how: BRANCHES.has(op) ? 'jump' : 'ref'}));
    }
    return {uses, rts, bad, exits};
  }
  const text = line.text;
  if (!text || /^rem\b/.test(text)) return {uses, rts, bad, exits};
  const plain = text.replace(/"[^"]*"|'[^']*'/g, ' ');
  if (/^on\b/.test(plain)) {
    tokensOf(line, false).forEach((name) => uses.push({name, how: 'jump'}));
    return {uses, rts, bad, exits};
  }
  const gosubs = new Set();
  for (const match of plain.matchAll(/\bgosub\s+(\w+)(\s+bank\d+)?/g)) {
    uses.push({name: match[1], how: match[2] ? 'jump' : 'gosub'});
    gosubs.add(match.index + match[0].indexOf(match[1], 5));
  }
  for (const match of plain.matchAll(/\breturn\b([^:]*)/g)) {
    if (/\botherbank\b/.test(match[1])) bad = true;
    else if (match[1].trim()) rts = true;
  }
  if (/\bpop\b/.test(plain)) bad = true;
  for (const match of plain.matchAll(TOKEN)) {
    if (gosubs.has(match.index)) continue;
    uses.push({name: nameOf(match[0]), how: 'jump'});
  }
  if (!/^if\b/.test(plain)) {
    const statements = plain.split(':');
    const last = statements[statements.length - 1].trim();
    if (/^(return|goto)\b/.test(last)) exits = true;
  }
  return {uses, rts, bad, exits};
};

// Lines [from, to) as a part that stands alone: in an asm block when its first line is, the block ended after it when it ends in one.
const standalone = (scanned, from, to, lineOf = (i) => scanned[i].raw) => {
  const out = [];
  if (from >= to) return out;
  if (scanned[from].asm) out.push('  asm');
  for (let i = from; i < to; i++) out.push(lineOf(i));
  const after = to < scanned.length ? scanned[to].asm : scanned[to - 1].asm && scanned[to - 1].kind !== 'asmEnd';
  if (after) out.push('end');
  return out;
};

// Renames whole names (and a data table's _length, _lo and _hi) by the map, keeping a leading dot.
const renameTokens = (line, renames) => (renames.size ? line.replace(TOKEN, (token) => {
  const dot = token.startsWith('.') ? '.' : '';
  const name = nameOf(token);
  if (renames.has(name)) return dot + renames.get(name);
  const base = tableNameOf(name);
  if (base !== name && renames.has(base)) return dot + renames.get(base) + name.slice(base.length);
  return token;
}) : line);

/**
 * Moves routines of a program out of bank 1 (see the top of this file).
 * @param {string} source The program made with the codeBanks option.
 * @param {string} symbols The symbols of its build (which ran out of room in bank 1).
 * @param {{romSize: string, need: number, cut: (number|undefined)}} options need: the bytes to take out of bank 1; cut: bytes kept free
 *     in each code bank besides the margin.
 * @return {{source: string, banks: !Array<{bank: number, routines: !Array<string>, bytes: number}>, shared: !Array<string>}|{error: string}}
 */
export const placeCodeInBanks7800 = (source, symbols, {romSize, need, cut = 0}) => {
  const lines = source.split('\n');
  const scanned = scan(lines);
  const sym = symbolMap7800(symbols);
  const at4k = romAt4k7800(romSize);
  const lastBank = parseInt(romSize, 10) / 16;
  const labelLine = (name) => scanned.findIndex((line) => line.kind === 'label' && line.raw === name);
  const moveStart = labelLine('_cbmove_s');
  const moveEnd = labelLine('_cbmove_e');
  const tabStart = labelLine('_cbtab_s');
  const tabEnd = labelLine('_cbtab_e');
  if (moveStart < 0 || moveEnd < 0 || tabStart < 0 || tabEnd < 0) return {error: 'the program has no marks of the routines that can move'};
  const bank1End = lines.findIndex((line) => /^\s*bank\s+\d+\s*$/.test(line));
  if (bank1End < tabEnd) return {error: 'the program has no banks after bank 1'};
  const bankLines = lines.map((line, i) => [i, /^\s*bank\s+(\d+)\s*$/.exec(line)]).filter(([, m]) => m).map(([i, m]) => [i, Number(m[1])]);
  const lastBankLine = (bankLines.find(([, bank]) => bank === lastBank) || [-1])[0];
  if (lastBankLine < 0) return {error: 'the program has no last bank'};
  // (Where the routines that call across banks go in the last bank, an asm block's label: see generators/b7800.js finish.)
  const stubsLine = lines.findIndex((line, i) => i > lastBankLine && line === '_cbstubs');
  const firstFree = Math.max(1, ...bankLines.map(([, bank]) => bank).filter((bank) => bank < lastBank)) + 1;
  if (firstFree >= lastBank) return {error: 'every bank between bank 1 and the last is taken'};
  if (!at4k && scanned.slice(tabEnd, bank1End).some((line) => /^(incgraphic|newblock|incmapfile)\b/.test(line.text))) {
    return {error: 'graphics are in bank 1, which is not in while code in another bank runs'};
  }
  // The tables the screen reads (copied to the same place in every code bank).
  const chipGoto = scanned.findIndex((line, i) => i < moveStart && line.text === 'goto _chipend');
  const chipFrom = labelLine('_chipstart');
  const chipEnd = labelLine('_chipend');
  const shared = new Set();
  if (chipFrom >= 0) {
    for (let i = chipFrom; i < chipEnd; i++) {
      const line = scanned[i];
      if (line.kind === 'label') shared.add(line.raw);
      const constant = /^([A-Za-z_]\w*)\s*=/.exec(line.raw);
      if (constant && line.asm) shared.add(constant[1]);
    }
  }
  if (!at4k && chipFrom >= 0 && chipGoto !== scanned.findIndex((line) => line.kind === 'code' && !/^(set|const|dim|rem)\b/.test(line.text))) {
    return {error: 'the tables the screen reads are not at the start of bank 1'};
  }

  // The pieces of code: cut at each label, outside the tables and the chip tables.
  const inChip = (i) => chipFrom >= 0 && i >= chipFrom && i < chipEnd;
  const inTables = (i) => i >= tabStart && i <= tabEnd;
  const pieces = [];
  const pieceAt = new Array(lines.length).fill(-1);
  for (let i = 0; i < bank1End; i++) {
    if (inChip(i) || inTables(i)) continue;
    const line = scanned[i];
    const prev = pieces[pieces.length - 1];
    if (!prev || line.kind === 'label' || pieceAt[i - 1] !== pieces.length - 1) {
      pieces.push({from: i, to: i + 1, label: line.kind === 'label' ? line.raw : null, movable: i > moveStart && i < moveEnd});
    } else {
      prev.to = i + 1;
    }
    pieceAt[i] = pieces.length - 1;
  }
  const codeLabels = new Map();
  pieces.forEach((piece, p) => {
    if (piece.label) codeLabels.set(piece.label, [...(codeLabels.get(piece.label) || []), p]);
  });
  pieces.forEach((piece) => {
    piece.uses = [];
    piece.rts = false;
    piece.bad = false;
    let lastExits = false;
    for (let i = piece.from; i < piece.to; i++) {
      const line = scanned[i];
      if (line.kind !== 'code' && line.kind !== 'data' && line.kind !== 'dataOpen') continue;
      if (line.kind === 'data') {
        tokensOf(line, false).forEach((name) => piece.uses.push({name, how: 'ref', line: i}));
        continue;
      }
      const use = lineUse(line);
      use.uses.forEach((u) => piece.uses.push({...u, line: i}));
      if (use.rts) piece.rts = true;
      if (use.bad) piece.bad = true;
      if (line.kind === 'code') lastExits = use.exits;
    }
    // (The mark of the routines that can move is after code that never runs on into it: see generators/b7800.js finish.)
    piece.fallsThrough = !lastExits && piece.label !== '_cbmove_s';
  });

  // The tables: cut at each label and data statement.
  const tables = [];
  for (let i = tabStart + 1; i < tabEnd; i++) {
    const line = scanned[i];
    const starts = line.kind === 'label' || line.kind === 'dataOpen';
    if (starts || !tables.length) tables.push({from: i, to: i + 1, names: [], uses: []});
    else tables[tables.length - 1].to = i + 1;
    const table = tables[tables.length - 1];
    if (line.kind === 'label') table.names.push(line.raw);
    if (line.kind === 'dataOpen') table.names.push(/^\w+\s+(\w+)/.exec(line.text)[1]);
    const constant = /^([A-Za-z_]\w*)\s*=/.exec(line.raw);
    if (constant && line.asm) table.names.push(constant[1]);
    if (line.kind === 'code' || line.kind === 'data') tokensOf(line, line.asm).forEach((name) => table.uses.push(name));
  }
  const tableOf = new Map();
  tables.forEach((table, t) => table.names.forEach((name) => tableOf.set(name, t)));
  const findTable = (name) => (tableOf.has(name) ? tableOf.get(name) : tableOf.has(tableNameOf(name)) ? tableOf.get(tableNameOf(name)) : -1);
  // (Names the code in the other banks and the last bank defines, each with whether it switches banks: the title's banks are not always
  // there, and a routine of the last bank that writes the bank register, _ttshow, comes back with another bank in. Code there that refers
  // to a piece holds it to bank 1.)
  const outsideNames = new Map();
  const outsideUses = new Set();
  for (let i = bank1End; i < lines.length; i++) {
    const line = scanned[i];
    if (line.kind === 'label') {
      let end = i + 1;
      while (end < lines.length && !/^(rts|rti)\b/i.test(scanned[end].text) && scanned[end].kind !== 'asmEnd') end++;
      outsideNames.set(line.raw, i < lastBankLine || lines.slice(i, end).some((text) => /\$(8000|3000)\b/.test(text)));
    }
    if (line.kind === 'code' || line.kind === 'data') tokensOf(line, line.asm).forEach((name) => outsideUses.add(name));
  }
  if (!at4k) {
    const read = tables.find((table) => table.names.some((name) => outsideUses.has(name)));
    if (read) return {error: `code outside bank 1 reads the table ${read.names[0]}`};
  }

  // Whether a call from another bank to a label comes back, by what the routine reaches by its jumps and running on: a gosub (7800basic's
  // gosub X bankN, kind 'gosub') when all of it ends in a plain return, which goes back by the bank the call put on the stack; a jsr
  // through a routine in the last bank that switches the bank in and back (kind 'jsr', see stubLines) when none of it leaves in a way no
  // call comes back from, nor jumps to a routine outside bank 1 that switches banks.
  const safeMemo = new Map();
  const safe = (name, kind) => {
    const key = `${kind} ${name}`;
    if (safeMemo.has(key)) return safeMemo.get(key);
    const start = codeLabels.get(name) || [];
    let ok = start.length === 1;
    const seen = new Set(start);
    const todo = [...start];
    while (ok && todo.length) {
      const p = todo.pop();
      const piece = pieces[p];
      if (piece.bad || (kind === 'gosub' && piece.rts)) ok = false;
      const next = [];
      if (piece.fallsThrough) next.push(p + 1);
      piece.uses.forEach(({name: target, how, line}) => {
        if (how === 'gosub' || how === 'call') return;
        if (codeLabels.has(target)) next.push(...codeLabels.get(target));
        // (A jump out of bank 1's code, to the last bank's or to 7800basic's routines, comes back with their rts.)
        else if (how === 'jump' && kind === 'gosub' && (outsideNames.has(target) || (scanned[line].asm && /^jmp\b/i.test(scanned[line].text)))) ok = false;
        else if (how === 'jump' && outsideNames.get(target)) ok = false;
      });
      next.forEach((n) => {
        if (n < pieces.length && !seen.has(n)) {
          seen.add(n);
          todo.push(n);
        }
      });
    }
    safeMemo.set(name, ok);
    return ok;
  };
  // (144k, 272k, 528k: whether code in bank 1 switches banks, reaching code that can move or the code outside bank 1.)
  const switchMemo = new Map();
  const switchesBanks = (name) => {
    if (switchMemo.has(name)) return switchMemo.get(name);
    const seen = new Set(codeLabels.get(name) || []);
    const todo = [...seen];
    let switches = false;
    while (!switches && todo.length) {
      const piece = pieces[todo.pop()];
      if (piece.movable) {
        switches = true;
        break;
      }
      const next = piece.fallsThrough ? [pieceAt[piece.to] >= 0 ? pieceAt[piece.to] : -1] : [];
      piece.uses.forEach(({name: target}) => {
        if (outsideNames.get(target)) switches = true;
        if (codeLabels.has(target)) next.push(...codeLabels.get(target));
      });
      next.forEach((n) => {
        if (n >= 0 && !seen.has(n)) {
          seen.add(n);
          todo.push(n);
        }
      });
    }
    switchMemo.set(name, switches);
    return switches;
  };

  // The groups of pieces that go together (union-find; PIN is bank 1's main program).
  const PIN = pieces.length;
  const parent = Array.from({length: pieces.length + 1}, (_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  // (held: for each group held to bank 1, the first piece and what held it, for the message when too little can move.)
  const held = [];
  const union = (a, b, why = '') => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if ((ra === PIN) !== (rb === PIN)) {
      const other = ra === PIN ? b : a;
      held.push({label: pieces[other] ? pieces[other].label : null, why, by: pieces[a === other ? b : a] ? pieces[a === other ? b : a].label : null});
    }
    if (rb === PIN) parent[ra] = rb;
    else parent[rb] = ra;
  };
  // (The calls that may cross banks: kind 'far', a gosub that 7800basic sends to the other bank, or 'stub', a jsr or gosub through a
  // routine in the last bank.)
  const farCalls = [];
  pieces.forEach((piece, p) => {
    if (!piece.movable) union(p, PIN);
    if (piece.label && outsideUses.has(piece.label)) union(p, PIN, 'used outside bank 1');
    if (piece.fallsThrough) union(p, p + 1 < pieces.length ? p + 1 : PIN, 'runs on');
    piece.uses.forEach((use) => {
      const {name, how} = use;
      if (piece.movable && outsideNames.get(name)) union(p, PIN, `refers to ${name}`);
      if (!codeLabels.has(name)) return;
      codeLabels.get(name).forEach((t) => {
        const target = pieces[t];
        if (!target.movable && at4k) {
          if (piece.movable && switchesBanks(name)) union(p, t, `${how} ${name}`);
          else if (!piece.movable) union(p, t);
        } else if (how === 'gosub' && safe(name, 'gosub')) {
          farCalls.push({from: p, to: t, line: use.line, name, kind: 'far'});
        } else if ((how === 'gosub' || how === 'call') && safe(name, 'jsr') && stubsLine >= 0) {
          farCalls.push({from: p, to: t, line: use.line, name, kind: 'stub', asm: scanned[target.from].asm});
        } else {
          union(p, t, `${how} ${name}`);
        }
      });
    });
  });
  // (A table that holds code labels: the code that reads it goes with them; one the chip tables hold stays in bank 1.)
  const tableUsers = tables.map(() => new Set());
  pieces.forEach((piece, p) => piece.uses.forEach(({name}) => {
    const t = findTable(name);
    if (t >= 0) tableUsers[t].add(p);
  }));
  // (Tables a table refers to are read where it is.)
  const tableRefs = tables.map((table) => new Set(table.uses.map(findTable).filter((t) => t >= 0)));
  let grew = true;
  while (grew) {
    grew = false;
    tables.forEach((_, t) => tableRefs[t].forEach((r) => tableUsers[t].forEach((p) => {
      if (!tableUsers[r].has(p)) {
        tableUsers[r].add(p);
        grew = true;
      }
    })));
  }
  tables.forEach((table, t) => {
    const labels = table.uses.filter((name) => codeLabels.has(name)).flatMap((name) => codeLabels.get(name));
    if (!labels.length) return;
    labels.forEach((l) => {
      union(l, labels[0], `table ${table.names[0]}`);
      tableUsers[t].forEach((p) => union(p, l, `table ${table.names[0]}`));
    });
  });
  if (chipFrom >= 0) {
    for (let i = chipFrom; i < chipEnd; i++) {
      if (scanned[i].kind !== 'code') continue;
      for (const name of tokensOf(scanned[i], scanned[i].asm)) {
        if (codeLabels.has(name)) codeLabels.get(name).forEach((p) => union(p, PIN, 'in the chip tables'));
        if (!at4k && findTable(name) >= 0) return {error: `a table the screen reads refers to ${name}, a table that is not copied to every bank`};
      }
    }
  }

  // The groups that can move: their bytes (from the build's symbols) and the gosubs from outside them.
  const addressOf = (name) => (sym.has(name) ? sym.get(name) : null);
  const pieceBytes = (p) => {
    const piece = pieces[p];
    const next = pieces[p + 1];
    if (!piece.label || !next || !next.label) return null;
    const from = addressOf(piece.label);
    const to = addressOf(next.label);
    return from === null || to === null || to < from ? null : to - from;
  };
  const groups = new Map();
  pieces.forEach((piece, p) => {
    const root = find(p);
    if (root === PIN) return;
    if (!groups.has(root)) groups.set(root, {pieces: [], bytes: 0, known: true, callsIn: 0, farIn: 0, farOut: 0, tables: new Set()});
    const group = groups.get(root);
    group.pieces.push(p);
    const bytes = pieceBytes(p);
    if (bytes === null) group.known = false;
    else group.bytes += bytes;
  });
  farCalls.forEach(({from, to, kind}) => {
    const a = find(from);
    const b = find(to);
    if (a === b) return;
    if (groups.has(b)) groups.get(b).callsIn += 1;
    if (kind !== 'far') return;
    if (groups.has(b)) groups.get(b).farIn += 1;
    if (groups.has(a)) groups.get(a).farOut += 1;
  });
  tableUsers.forEach((users, t) => users.forEach((p) => {
    const root = find(p);
    if (groups.has(root)) groups.get(root).tables.add(t);
  }));
  const tableBytes = (t) => {
    const table = tables[t];
    const next = tables[t + 1];
    const from = table.names.length ? addressOf(table.names[0]) : null;
    const to = next && next.names.length ? addressOf(next.names[0]) : addressOf('_cbtab_e');
    return from === null || to === null || to < from ? 0 : to - from + (scanned[table.from].kind === 'dataOpen' ? 3 : 0);
  };
  // (Each code bank starts with the chip tables, after the jump over them, as bank 1 does.)
  const sharedBytes = !at4k && chipFrom >= 0 ? (addressOf('_chipend') || 0x8000) - 0x8000 : 0;
  const capacity = BANK_BYTES - sharedBytes - MARGIN - cut;
  const candidates = [...groups.entries()].filter(([, group]) => group.known && group.callsIn > 0 && group.bytes > 0 &&
    group.bytes < capacity).map(([root, group]) => ({root, ...group, saves: group.bytes - FAR_CALL_BYTES * group.farIn}))
      .filter((group) => group.saves > 0).sort((a, b) => b.saves - a.saves);
  const chosen = [];
  let saved = 0;
  for (const group of candidates) {
    if (saved >= need) break;
    chosen.push(group);
    saved += group.saves;
  }
  if (saved < need) {
    return {held, groups: candidates, error: `the routines that can go in other banks take ${saved} bytes out of bank 1, and ${need} must go (code that the main ` +
      'program jumps to, or that ends in a way a call from another bank cannot come back from, stays in bank 1)'};
  }
  // Into the banks: the biggest first, each where it fits with the tables it reads that the bank has no copy of yet.
  const banks = [];
  const bankOfGroup = new Map();
  [...chosen].sort((a, b) => b.bytes - a.bytes).forEach((group) => {
    const extra = (bank) => (at4k ? 0 : [...group.tables].filter((t) => !bank.tables.has(t)).reduce((sum, t) => sum + tableBytes(t), 0)) +
      FAR_CALL_BYTES * group.farOut;
    let bank = banks.find((b) => b.bytes + group.bytes + extra(b) <= capacity);
    if (!bank) {
      if (firstFree + banks.length >= lastBank) return;
      bank = {bank: firstFree + banks.length, bytes: 0, tables: new Set(), groups: []};
      banks.push(bank);
    }
    bank.bytes += group.bytes + extra(bank);
    group.tables.forEach((t) => bank.tables.add(t));
    bank.groups.push(group);
    bankOfGroup.set(group.root, bank.bank);
  });
  if (chosen.some((group) => !bankOfGroup.has(group.root))) {
    return {error: `the routines to move need more than the ${lastBank - firstFree} free banks`};
  }
  const bankOfPiece = (p) => bankOfGroup.get(find(p)) || 1;

  // Where each table goes: bank 1 when code there reads it (or nothing does), else the first bank whose code reads it; copies (renamed)
  // in the other banks whose code reads it.
  const tableHome = tables.map((table, t) => {
    if (at4k) return 1;
    const readers = new Set([...tableUsers[t]].map(bankOfPiece));
    if (!readers.size || readers.has(1)) return 1;
    return Math.min(...readers);
  });
  const tableCopies = tables.map((table, t) => {
    if (at4k) return new Set();
    const readers = new Set([...tableUsers[t]].map(bankOfPiece));
    readers.delete(tableHome[t]);
    return readers;
  });
  const renamesIn = (bank) => {
    const renames = new Map();
    tables.forEach((table, t) => {
      if (tableCopies[t].has(bank)) table.names.forEach((name) => renames.set(name, `${name}_cb${bank}`));
    });
    return renames;
  };

  // The calls that now cross banks: a gosub to bankN, or a jsr or gosub to the routine in the last bank (X_fkN, N the caller's bank)
  // that switches the routine's bank in, calls it, and switches the caller's back.
  const farAt = new Map();
  const stubs = new Map();
  farCalls.forEach(({from, to, line, name, kind, asm}) => {
    const target = bankOfPiece(to);
    const caller = bankOfPiece(from);
    if (target === caller) return;
    if (!farAt.has(line)) farAt.set(line, new Map());
    if (kind === 'far') {
      farAt.get(line).set(name, `${name} bank${target}`);
      return;
    }
    const stub = `${name}_fk${caller}`;
    farAt.get(line).set(name, stub);
    stubs.set(stub, {name, asm, target, caller});
  });
  const lineText = (i, renames = new Map()) => {
    let text = lines[i];
    if (farAt.has(i)) {
      const calls = farAt.get(i);
      text = scanned[i].asm ?
        text.replace(/\b(jsr\s+)\.?(\w+)\b/gi, (all, jsr, name) => (calls.has(name) ? `${jsr}${calls.get(name)}` : all)) :
        text.replace(/\bgosub\s+(\w+)\b(?!\s+bank)/g, (all, name) => (calls.has(name) ? `gosub ${calls.get(name)}` : all));
    }
    return renameTokens(text, renames);
  };
  // (A bank's number as the bank register takes it: 0 for bank 1, or for bank 2 where bank 1 is always there; as 7800basic's
  // loadrombank writes it.)
  const select = (bank) => [`  lda #${bank - (at4k ? 2 : 1)}`, '  ifconst BANKRAM', '  sta currentbank', '  ora currentrambank', '  endif',
    '  ifconst MCPDEVCART', '  ora #$18', '  sta $3000', '  else', '  sta $8000', '  endif'];
  // (A and the flags it sets kept across the switches; a basic label is .name. Bank 1 is not switched back where it is always there.)
  const stubLines = [...stubs.entries()].flatMap(([stub, {name, asm, target, caller}]) => [stub, `.${stub}`, '  pha', ...select(target),
    '  pla', `  jsr ${asm ? name : `.${name}`}`, ...(at4k && caller === 1 ? [] : ['  pha', ...select(caller), '  pla']), '  rts']);

  // Bank 1: without the pieces and the tables that went, an asm block opened or ended where a part that went changed it.
  const gone = new Array(lines.length).fill(false);
  pieces.forEach((piece, p) => {
    if (bankOfPiece(p) !== 1) for (let i = piece.from; i < piece.to; i++) gone[i] = true;
  });
  tables.forEach((table, t) => {
    if (tableHome[t] !== 1) for (let i = table.from; i < table.to; i++) gone[i] = true;
  });
  const bank1 = [];
  for (let i = 0; i < lastBankLine; i++) {
    if (gone[i]) {
      if (i + 1 < lines.length && !gone[i + 1] && scanned[i + 1].asm !== firstOfRun(gone, scanned, i)) {
        bank1.push(scanned[i + 1].asm ? '  asm' : 'end');
      }
      continue;
    }
    bank1.push(lineText(i));
  }
  // The code banks: the chip tables, the tables the bank's code reads, its pieces.
  const made = banks.map((bank) => {
    const renames = renamesIn(bank.bank);
    const out = ['', ` bank ${bank.bank}`];
    if (sharedBytes) {
      const chipRenames = new Map([...shared, '_chipend'].map((name) => [name, `${name}_cb${bank.bank}`]));
      for (let i = chipGoto; i <= chipEnd; i++) out.push(renameTokens(lines[i], chipRenames));
    }
    tables.forEach((table, t) => {
      if (tableHome[t] === bank.bank || tableCopies[t].has(bank.bank)) {
        out.push(...standalone(scanned, table.from, table.to, (i) => lineText(i, renames)));
      }
    });
    // (The routines named: those called from another bank.)
    const routines = [...new Set(farCalls.filter(({from, to}) => bankOfPiece(to) === bank.bank && bankOfPiece(from) !== bank.bank)
        .map(({name}) => name))];
    bank.groups.flatMap((group) => group.pieces).sort((a, b) => a - b).forEach((p) => {
      out.push(...standalone(scanned, pieces[p].from, pieces[p].to, (i) => lineText(i, renames)));
    });
    return {bank: bank.bank, routines, bytes: bank.bytes, lines: out};
  });
  const lastBankLines = lines.slice(lastBankLine);
  if (stubLines.length) lastBankLines.splice(stubsLine - lastBankLine + 1, 0, ...stubLines);
  const text = [...bank1, ...made.flatMap((bank) => bank.lines), '', ...lastBankLines].join('\n');
  return {source: text, banks: made.map(({bank, routines, bytes}) => ({bank, routines, bytes})), shared: [...shared]};
};

// (For a run of lines that went from i back: whether the first was in an asm block.)
const firstOfRun = (gone, scanned, i) => {
  let k = i;
  while (k > 0 && gone[k - 1]) k--;
  return scanned[k].asm;
};

/**
 * Whether a build of placeCodeInBanks7800's program has the chip tables of every code bank at bank 1's addresses: null, or the problem.
 * @param {{banks: !Array<{bank: number}>, shared: !Array<string>}} placed
 * @param {string} symbols
 * @return {?string}
 */
export const checkCodeBanks7800 = (placed, symbols) => {
  const sym = symbolMap7800(symbols);
  for (const {bank} of placed.banks) {
    for (const name of placed.shared) {
      const copy = `${name}_cb${bank}`;
      if (!sym.has(copy)) continue;
      if (sym.get(copy) !== sym.get(name)) return `bank ${bank}'s copy of ${name} is at $${sym.get(copy).toString(16)}, not $${sym.get(name).toString(16)}`;
    }
  }
  return null;
};
