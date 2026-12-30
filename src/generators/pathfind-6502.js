'use strict';

// A* path finding in 6502 assembly (asked 2026-12-28), for the consoles whose blocks run as 6502 code with RAM enough for it (the second
// console; the PXE kernel). It does what utils/pathfind.js aStar does: from the target back to the object, 8 directions, no corner of a wall
// cut, every cell it settles keeping the direction of its next step toward the target. A diagonal step costs as the Set path diagonal
// cost block sets _pfdk (asked 2026-12-29): 0 1.5 times a straight step (a straight step 2, a diagonal 3; 0 so that RAM cleared at the start
// gives it), 1 the same (1 and 1), 2 two times (1 and 2); the guess is the cost to the object with no wall in the way (of the larger and
// the smaller of its distances across and down: 2 the larger plus the smaller, the larger, the two added). A search keeps _pfdk as it
// starts in _pfde; at 1.5 times, one that left a step out for its cost (_pfov) and found no path searches again at the same cost (asked
// 2026-12-29), so a long path is still found. A change of direction costs more as the Set path bend cost block sets _pfbk (asked
// 2026-12-29): 0 nothing, 1 or 2 straight steps' cost (on a cell's way toward the target, its settled direction: the cell's best cost
// is kept for one way only, so a path with fewer bends is mostly, not always, the one found).
//
// The cells are those of a window of the playfield (wide x tall, at most `width` across, a power of two, and `height` down), a byte each in
// `grid`, row after row (`width` bytes a row): 0 not reached yet, the cost from the target plus 1 while it waits in the open list, 247 a
// wall (so `ok` is asked once a cell: it is the slow part), 248 plus the direction of its next step once it is settled. So a path costs at
// most 245 (245 straight steps, about 122 at 1.5 times, less with bend costs; a search that needs more finds none). The open list is a binary heap of `cap` entries (at
// most 127), five arrays of a byte an entry: f (cost plus guess), g (cost), the column, the row and the direction; the lowest f first, then
// the most cost. A cell found again at less cost is put in again (the older entry is passed over when it comes out). When the heap is
// full a new entry takes the place of its last one when its f is lower, else it is left out (a very wide search can then miss a path or
// take a longer one; 2026-12-29: before, it was always left out, and bend costs, which make the search wider, then gave poor paths).
//
// The platform gives `ok`: a routine that takes a cell of the window (X column, Y row) and leaves A 1 (and Z clear) when an object may stand
// there (its whole box clear of walls), else A 0; it may use temp3 to temp9 and must leave temp1 and temp2 alone only where said below (it is
// never called while they hold a cell's address).
//
// The routines (labels start with the prefix, _pf):
//   _pfstart: a new search from _pfsc, _pfsr (the object's cell) to _pftc, _pftr (the target's), in the window _pfww x _pfwh: _pfst 1
//     (searching). Its first steps clear the grid, a row a step (_pfcl the rows left; a big grid at once would take a frame or more),
//     then it is 3 (no path) when either cell is a wall.
//   _pfrun: one step of the search: the best cell taken from the open list (and its walls found), or one of its neighbors put in (a few
//     hundred cycles; call it while _pfst is 1, as often as the frame has time for); _pfst becomes 2 (found, _pflen the steps) or 3.
//   _pfdir: the direction of the next step from cell X, Y (0 to 7), 255 at the target or a cell the search did not settle.
// Scratch: temp1 and temp2 (a cell's address).
// v: the generator's variable names (name -> its name in the program); bytes(name, count): a run of bytes.
// prepass (the 2600, where `ok` is a box test of the playfield, slow and of a cost that must be known for each step): the clearing goes a cell
// a step and marks every cell of the window then, 0 or a wall (_pfcx the column), so the search never asks `ok`; and a call of _pfrun that
// finds no neighbor left to put in does nothing more (without it, it goes on to take the next cell), and a cell taken has its neighbors
// looked at in the next call (_pfk 10 until then), so a call is one kind of step, of a cost known before it.
// rows: the grid's rows, when its width is not a power of two: a cell's address is then its row's (the tables _pfrlo and _pfrhi, see
// gridRowTables) plus its column.
export const aStarAsm = ({v, bytes, grid, width, cap, ok, prepass = false, rows = 0}) => {
  const shift = Math.log2(width);
  const [st, sc, sr, tc, tr, ww, wh, hn, c, r, g, d, m, nc, nr, nf, ng, ndir, i, hi, t, k, len, cl] =
    ['_pfst', '_pfsc', '_pfsr', '_pftc', '_pftr', '_pfww', '_pfwh', '_pfhn', '_pfc', '_pfr', '_pfg', '_pfd', '_pfm', '_pfnc', '_pfnr',
      '_pfnf', '_pfng', '_pfndir', '_pfi', '_pfhi', '_pft', '_pfk', '_pflen', '_pfcl'].map(v);
  const cx = prepass ? v('_pfcx') : null;
  const [dk, de, ov, bk] = ['_pfdk', '_pfde', '_pfov', '_pfbk'].map(v);
  // (With the pass, _pflv counts the heap's levels an entry moves by, for the step's cost; the platform clears it.)
  const lv = prepass ? [`inc ${v('_pflv')}`] : [];
  const scan = prepass ? '_pfe2p' : '_pfe2';
  // (Whether the object may stand on cell X, Y: asked, or with the pass made read from the grid: A 1 and Z clear when it may.)
  const isOk = (label) => (prepass ? ['jsr _pfaddr', 'ldy #0', 'lda (temp1),y', `beq ${label}`, 'lda #0', `beq ${label}x`, `@${label}`, 'lda #1',
    `@${label}x`] : ['jsr ok_']);
  const [hf, hg, hc, hr, hd] = ['_pfhf', '_pfhg', '_pfhc', '_pfhr', '_pfhd'].map((name) => bytes(name, cap));
  // (Copies heap entry Y to entry X, and the new entry to entry X.)
  const move = [hf, hg, hc, hr, hd].flatMap((array) => [`lda ${array},y`, `sta ${array},x`]);
  const place = [[nf, hf], [ng, hg], [nc, hc], [nr, hr], [ndir, hd]].flatMap(([from, to]) => [`lda ${from}`, `sta ${to},x`]);
  return [
    // _pfaddr: temp1 and temp2 the address of cell X, Y.
    ...(rows ? ['@_pfaddr', 'txa', 'clc', 'adc _pfrlo,y', 'sta temp1', 'lda _pfrhi,y', 'adc #0', 'sta temp2', 'rts'] :
      ['@_pfaddr', 'stx temp1', 'lda #0', 'sta temp2', 'tya', ...Array(shift).fill(['asl', 'rol temp2']).flat(), 'ora temp1', 'clc',
        `adc #<${grid}`, 'sta temp1', 'lda temp2', `adc #>${grid}`, 'sta temp2', 'rts']),
    // _pfh: the guess for cell _pfnc, _pfnr (see above), 255 at the most; X used.
    '@_pfh', `lda ${nc}`, 'sec', `sbc ${sc}`, 'bcs _pfh1', 'eor #$FF', 'adc #1', '@_pfh1', `sta ${t}`, `lda ${nr}`, 'sec', `sbc ${sr}`,
    'bcs _pfh2', 'eor #$FF', 'adc #1', '@_pfh2', `cmp ${t}`, 'bcs _pfh3', 'tax', `lda ${t}`, `stx ${t}`,
    // (A the larger, _pft the smaller: by _pfdk, 2 A plus the smaller, A, or A plus the smaller.)
    '@_pfh3', `ldx ${de}`, 'beq _pfh4', 'dex', 'beq _pfh6', 'bne _pfh7', '@_pfh4', 'asl', 'bcs _pfh5',
    '@_pfh7', 'clc', `adc ${t}`, 'bcc _pfh6', '@_pfh5', 'lda #255', '@_pfh6', 'rts',
    // _pfstart (see above).
    // (_pfst2: the search again, at the same diagonal cost, see above.)
    '@_pfstart', `lda ${dk}`, `sta ${de}`, '@_pfst2', 'lda #0', `sta ${hn}`, `sta ${len}`, `sta ${k}`, `sta ${ov}`, ...(prepass ? [`sta ${cx}`] : []),
    `lda ${wh}`, `sta ${cl}`, 'lda #1', `sta ${st}`, 'rts',
    // (A step of the clearing: row _pfcl less 1, or with the pass a cell of it, from the left; after the last, the two cells and the target in the
    // open list.)
    ...(prepass ? ['@_pfclr', `lda ${cl}`, 'sec', 'sbc #1', `sta ${nr}`, `lda ${cx}`, `sta ${nc}`, 'tax', `ldy ${nr}`, 'jsr ok_', 'beq _pfclw',
      'lda #0', 'beq _pfclv', '@_pfclw', 'lda #247', '@_pfclv', 'pha', `ldx ${nc}`, `ldy ${nr}`, 'jsr _pfaddr', 'pla', 'ldy #0', 'sta (temp1),y',
      `inc ${cx}`, `lda ${cx}`, `cmp ${ww}`, 'bcc _pfclr1', 'lda #0', `sta ${cx}`, `dec ${cl}`, `lda ${cl}`, 'beq _pfclrd', '@_pfclr1', 'rts'] :
      ['@_pfclr', `dec ${cl}`, `ldy ${cl}`, 'ldx #0', 'jsr _pfaddr', 'lda #0', `ldy #${width - 1}`, '@_pfclr1', 'sta (temp1),y', 'dey',
        'bpl _pfclr1', `lda ${cl}`, 'beq _pfclrd', 'rts']),
    '@_pfclrd', `ldx ${tc}`, `ldy ${tr}`, ...isOk('_pfok1_'), 'beq _pfnone', `ldx ${sc}`, `ldy ${sr}`, ...isOk('_pfok2_'), 'beq _pfnone',
    `ldx ${tc}`, `ldy ${tr}`, 'jsr _pfaddr', 'lda #1', 'ldy #0', 'sta (temp1),y',
    `lda ${tc}`, `sta ${nc}`, `lda ${tr}`, `sta ${nr}`, 'jsr _pfh', `sta ${nf}`, 'lda #0', `sta ${ng}`, `sta ${ndir}`, 'jsr _pfpush',
    'lda #1', `sta ${st}`, 'rts',
    '@_pfnone', 'lda #3', `sta ${st}`, 'rts',
    // _pfstep: the step X from the cell: the neighbor goes in the heap unless it is closed or already open with a g as low.
    // (The step's cost plus 1 in _pfnf first, from _pfstc by _pfde and whether the step is diagonal, see above; and the bend's cost when
    // the way of the step, X's opposite, is not the cell's, unless the cell is the target (g 0): _pfbk straight steps.)
    '@_pfstep', 'txa', 'lsr', `lda ${de}`, 'rol', 'tay', 'lda _pfstc,y', `sta ${nf}`,
    `lda ${bk}`, 'beq _pfsb', `ldy ${g}`, 'beq _pfsb', 'txa', 'eor #4', `cmp ${d}`, 'beq _pfsb', `lda ${bk}`, `ldy ${de}`, 'bne _pfsb1', 'asl',
    '@_pfsb1', 'clc', `adc ${nf}`, `sta ${nf}`, '@_pfsb',
    `lda ${c}`, 'clc', 'adc _pfdx,x', `sta ${nc}`, `lda ${r}`, 'clc', 'adc _pfdy,x', `sta ${nr}`, `ldx ${nc}`, `ldy ${nr}`,
    'jsr _pfaddr', 'ldy #0', 'lda (temp1),y', `sta ${t}`, 'cmp #248', 'bcs _pfe10', `lda ${g}`, 'clc', `adc ${nf}`, 'bcs _pfeov', 'cmp #247',
    'bcs _pfeov',
    `ldx ${t}`, 'beq _pfe7', `cmp ${t}`, 'bcs _pfe10',
    '@_pfe7', 'ldy #0', 'sta (temp1),y', 'sec', 'sbc #1', `sta ${ng}`, 'jsr _pfh', 'clc', `adc ${ng}`, 'bcc _pfe8', 'lda #255', '@_pfe8',
    `sta ${nf}`, `lda ${i}`, 'eor #4', `sta ${ndir}`, 'jmp _pfpush',
    '@_pfe10', 'rts', '@_pfeov', 'lda #1', `sta ${ov}`, 'rts',
    // _pfrun (see above): _pfk 0 takes a cell, then 1 to 8 its neighbors (those that may be stepped to; a diagonal only with both cells
    // beside it), one put in a call.
    '@_pfrun', `lda ${st}`, 'cmp #1', 'beq _pfrun0', '@_pfrunx', 'rts', '@_pfrun0', `lda ${cl}`, 'beq _pfrun1', 'jmp _pfclr', '@_pfrun1', `lda ${k}`,
    'bne _pfrun2', 'jmp _pfexpand',
    '@_pfrun2', ...(prepass ? ['cmp #10', 'bne _pfrun2b', 'jmp _pfe2', '@_pfrun2b'] : []), 'cmp #9', 'bcs _pfrun5', 'tax', 'dex', `stx ${i}`, `inc ${k}`, `lda ${m}`, 'and _pfbit,x', 'beq _pfrun3', 'txa', 'lsr',
    'bcs _pfrun4', 'jmp _pfstep', '@_pfrun4', `lda ${m}`, 'and _pfdiag,x', 'cmp _pfdiag,x', 'bne _pfrun3', 'jmp _pfstep',
    '@_pfrun3', `lda ${k}`, 'bne _pfrun2',
    // (With the pass, a call that finds no neighbor left ends there, the next call takes a cell: so a call is one kind of step, of a cost known
    // before it, see prepass.)
    '@_pfrun5', 'lda #0', `sta ${k}`, ...(prepass ? ['rts'] : []),
    // _pfexpand: the best cell of the open list settled (the end when it is the object's), and which of its 8 neighbors an object may
    // stand on found, a bit each (_pfk 1 then, for _pfrun to put them in).
    // (The open list empty: no path, or at 1.5 times after a step left out for its cost, the search again, see above.)
    '@_pfexpand', `lda ${hn}`, 'bne _pfe1', `lda ${ov}`, 'beq _pfe0', `lda ${de}`, 'bne _pfe0', 'lda #1', `sta ${de}`, 'jmp _pfst2',
    '@_pfe0', 'lda #3', `sta ${st}`, 'rts',
    '@_pfe1', 'jsr _pfpop', `ldx ${c}`, `ldy ${r}`, 'jsr _pfaddr', 'ldy #0', 'lda (temp1),y', 'cmp #248', 'bcs _pfex', `sta ${t}`,
    `lda ${g}`, 'clc', 'adc #1', `cmp ${t}`, 'bne _pfex',
    `lda ${d}`, 'ora #248', 'ldy #0', 'sta (temp1),y',
    `lda ${c}`, `cmp ${sc}`, `bne ${scan}`, `lda ${r}`, `cmp ${sr}`, `bne ${scan}`, `lda ${g}`, `sta ${len}`, 'lda #2', `sta ${st}`,
    '@_pfex', 'rts',
    // (With the pass, the neighbors are looked at in the next call: _pfk 10 until then.)
    ...(prepass ? ['@_pfe2p', 'lda #10', `sta ${k}`, 'rts'] : []),
    '@_pfe2', 'lda #0', `sta ${m}`, 'ldx #7',
    '@_pfe3', `stx ${i}`, `lda ${c}`, 'clc', 'adc _pfdx,x', `sta ${nc}`, `cmp ${ww}`, 'bcs _pfe4', `lda ${r}`, 'clc', 'adc _pfdy,x',
    `sta ${nr}`, `cmp ${wh}`, 'bcs _pfe4', `ldx ${nc}`, `ldy ${nr}`, 'jsr _pfaddr', 'ldy #0', 'lda (temp1),y', `beq ${prepass ? '_pfe3b' : '_pfe3a'}`,
    'cmp #247',
    'beq _pfe4', 'bne _pfe3b',
    // (A cell not reached yet: asked, and marked when it is a wall.)
    '@_pfe3a', `ldx ${nc}`, `ldy ${nr}`, 'jsr ok_', 'bne _pfe3b', `ldx ${nc}`, `ldy ${nr}`, 'jsr _pfaddr', 'lda #247', 'ldy #0',
    'sta (temp1),y', 'beq _pfe4',
    '@_pfe3b', `ldx ${i}`, 'lda _pfbit,x', `ora ${m}`, `sta ${m}`, '@_pfe4', `ldx ${i}`, 'dex', 'bpl _pfe3', 'lda #1', `sta ${k}`, 'rts',
    // _pfpush: the new entry (_pfnf, _pfng, _pfnc, _pfnr, _pfndir) into the heap (when it is full, in the last one's place or left out,
    // see above: the last is at the bottom of the heap, so its place is a hole for the new entry like a new one).
    // (The far branches go over a jmp: on PXE the ,Y forms are made longer, see utils/pxe-legalize.js.)
    '@_pfpush', `ldx ${hn}`, `cpx #${cap}`, 'bcc _pfpu0', `lda ${nf}`, `cmp ${hf}+${cap - 1}`, 'bcc _pfpuf', 'rts', '@_pfpuf',
    `ldx #${cap - 1}`, 'jmp _pfpu1', '@_pfpu0', `inc ${hn}`,
    '@_pfpu1', `stx ${hi}`, 'txa', 'bne _pfpu1a', 'jmp _pfpu3', '@_pfpu1a', 'sec', 'sbc #1', 'lsr', 'tay', `lda ${nf}`, `cmp ${hf},y`, 'bcc _pfpu2', 'bne _pfpu3',
    `lda ${hg},y`, `cmp ${ng}`, 'bcs _pfpu3',
    '@_pfpu2', ...lv, `ldx ${hi}`, ...move, 'tya', 'tax', 'jmp _pfpu1',
    '@_pfpu3', `ldx ${hi}`, ...place, '@_pfpushx', 'rts',
    // _pfpop: the best entry taken out into _pfg, _pfc, _pfr, _pfd (the heap is not empty).
    '@_pfpop', `lda ${hg}`, `sta ${g}`, `lda ${hc}`, `sta ${c}`, `lda ${hr}`, `sta ${r}`, `lda ${hd}`, `sta ${d}`, `dec ${hn}`, `ldx ${hn}`,
    ...[[hf, nf], [hg, ng], [hc, nc], [hr, nr], [hd, ndir]].flatMap(([from, to]) => [`lda ${from},x`, `sta ${to}`]), 'ldx #0',
    '@_pfpo1', `stx ${hi}`, 'txa', 'asl', 'clc', 'adc #1', `cmp ${hn}`, 'bcc _pfpo1a', 'jmp _pfpo4', '@_pfpo1a', 'tay', 'iny', `cpy ${hn}`, 'bcs _pfpo2',
    `lda ${hf},y`, 'dey', `cmp ${hf},y`, 'bcc _pfpor', 'bne _pfpoc', `lda ${hg},y`, 'iny', `cmp ${hg},y`, 'bcc _pfpoc', 'dey', 'jmp _pfpoc',
    '@_pfpor', 'iny', 'jmp _pfpoc',
    '@_pfpo2', 'dey',
    '@_pfpoc', `lda ${hf},y`, `cmp ${nf}`, 'bcc _pfpom', 'bne _pfpo4', `lda ${ng}`, `cmp ${hg},y`, 'bcs _pfpo4',
    '@_pfpom', ...lv, `ldx ${hi}`, ...move, 'tya', 'tax', 'jmp _pfpo1',
    '@_pfpo4', `ldx ${hi}`, ...place, 'rts',
    // _pfdir (see above).
    '@_pfdir', `cpx ${ww}`, 'bcs _pfdirn', `cpy ${wh}`, 'bcs _pfdirn', `cpx ${tc}`, 'bne _pfdir1', `cpy ${tr}`, 'beq _pfdirn',
    '@_pfdir1', 'jsr _pfaddr', 'ldy #0', 'lda (temp1),y', 'cmp #248', 'bcc _pfdirn', 'and #7', 'rts',
    '@_pfdirn', 'lda #255', 'rts',
  ].map((line) => line.replace(/\bok_\b/, ok));
};

// The tables of the rows' addresses (see aStarAsm's rows): [name, values] with values as assembler expressions.
export const gridRowTables = (grid, width, rows) => [
  ['_pfrlo', Array.from({length: rows}, (_, r) => `<(${grid}+${r * width})`)],
  ['_pfrhi', Array.from({length: rows}, (_, r) => `>(${grid}+${r * width})`)],
];

// The tables the routines read: the steps of the 8 directions, a bit for each, and the two bits a diagonal needs beside it.
export const PATH_TABLES_6502 = [
  ['_pfdx', [0, 1, 1, 1, 0, 255, 255, 255]],
  ['_pfdy', [255, 255, 0, 1, 1, 1, 0, 255]],
  ['_pfbit', [1, 2, 4, 8, 16, 32, 64, 128]],
  ['_pfdiag', [0, 5, 0, 20, 0, 80, 0, 65]],
  // (A step's cost plus 1 by _pfdk, straight then diagonal.)
  ['_pfstc', [3, 4, 2, 2, 2, 3]],
];

// The way of a step from its signs across and down (each 0 less, 1 none, 2 more): row by the sign down.
export const SIGN_DIRECTIONS = [7, 0, 1, 6, 255, 2, 5, 4, 3];

// The routines of the paths kept as corners (asked 2026-12-28) that every console shares: the searches taken in turn, the corners read
// from a search that found its path, an object's walk along them and the corners and steps the blocks read. Every object a path block
// names keeps a path by its index p (count of them): `arrays` names the tables, a byte an object (os its state: 0 none, 1 waiting for its
// search or in it, 2 found, 3 not found; gx, gy the place it goes to; cn its corners; ci the next one; pt 1 for a path cut short at the
// last corner it keeps; nw 1 for a path new since its walk started; wc, wr its walk's cell, and when a search finds its path the cell it started from; hd
// its way), and kc, kr the corners (cells:
// column and row), `corners` an object from _pfbase p. windowed: the search's cells are those of a window of the map from _pfox, _pfoy.
// The console gives (labels):
//   _pfbegin: the search of object X (its p + 1, in _pfobj): its cell (_pfsc, _pfsr) and its target's (_pftc, _pftr) worked out, then
//     _pfcn, _pfci, _pfpt of it 0, _pfec, _pfer its cell, _pfed 255 and a jmp to _pfstart; or a jmp to _pfgo3 (none).
//   _pfrun, _pfdir, _pfstart: the search (see aStarAsm).
//   _pfmcell: the cell (of the map) object X (its p) is on, in X and Y (Y 255 past the map).
//   _pfplace: the place on the screen of cell X, Y: _pfwx, _pfwy.
export const pathCornerAsm = ({v, arrays, count, corners, windowed = false}) => {
  const {os, gx, gy, cn, ci, pt, nw, wc, wr, hd, kc, kr} = arrays;
  const [obj, any, st, ec, er, ed, tc, tr, nx, ny, ox, oy, sc, sr] =
    ['_pfobj', '_pfany', '_pfst', '_pfec', '_pfer', '_pfed', '_pftc', '_pftr', '_pfnx', '_pfny', '_pfox', '_pfoy', '_pfsc', '_pfsr'].map(v);
  const [q1, q2, q3, q4, q5, q6] = ['_pfq1', '_pfq2', '_pfq3', '_pfq4', '_pfq5', '_pfq6'].map(v);
  // (The sign of a corner's column and row (Y its index) from q2, q3: the way toward it, in A.)
  const wayToCorner = ['lda #1', `sta ${q4}`, `lda ${kc},y`, `cmp ${q2}`, 'beq _pfwt2_', 'bcc _pfwt1_', 'lda #2', `sta ${q4}`, 'bne _pfwt2_',
    '@_pfwt1_', 'lda #0', `sta ${q4}`, '@_pfwt2_', 'lda #1', `sta ${q5}`, `lda ${kr},y`, `cmp ${q3}`, 'beq _pfwt4_', 'bcc _pfwt3_', 'lda #2',
    `sta ${q5}`, 'bne _pfwt4_', '@_pfwt3_', 'lda #0', `sta ${q5}`, '@_pfwt4_', `lda ${q5}`, 'asl', 'clc', `adc ${q5}`, 'clc', `adc ${q4}`,
    'tay', 'lda _pfsdir,y'];
  const numberedWay = (n) => wayToCorner.map((line) => line.replace(/_pfwt(\d)_/g, `_pfwt$1${n}`));
  return [
    // _pfgo: a step: a search started for the first object waiting (none: _pfany 0), a step of the search, a cell of the path found
    // followed, or the end of a search that found none.
    '@_pfgo', `lda ${obj}`, 'bne _pfgo1', `lda ${any}`, 'beq _pfgox', 'jmp _pfpick',
    '@_pfgo1', `lda ${st}`, 'cmp #1', 'bne _pfgo2', 'jmp _pfrun',
    '@_pfgo2', 'cmp #2', 'bne _pfgo3', 'jmp _pfext',
    '@_pfgo3', `ldx ${obj}`, 'lda #3', `sta ${os}-1,x`, 'lda #0', `sta ${obj}`, '@_pfgox', 'rts',
    '@_pfpick', 'ldx #0', '@_pfpk1', `lda ${os},x`, 'cmp #1', 'beq _pfpk2', 'inx', `cpx #${count}`, 'bne _pfpk1', 'lda #0', `sta ${any}`, 'rts',
    '@_pfpk2', 'inx', `stx ${obj}`, 'jmp _pfbegin',
    // _pfext: a cell of the path found followed from the object's cell: where its way changes, a corner; at the target the last one.
    // (A path with more corners than it keeps ends at the last one, cut short.)
    '@_pfext', `ldx ${ec}`, `ldy ${er}`, 'jsr _pfdir', 'cmp #255', 'bne _pfex1',
    `lda ${ec}`, `cmp ${tc}`, 'bne _pfexb', `lda ${er}`, `cmp ${tr}`, 'bne _pfexb', 'jsr _pfrec',
    // (Found: the cell the search started from in wc, wr, for _pfwinit.)
    '@_pfexf', `ldx ${obj}`, 'lda #2', `sta ${os}-1,x`, 'lda #1', `sta ${nw}-1,x`, `lda ${sc}`, ...(windowed ? ['clc', `adc ${ox}`] : []),
    `sta ${wc}-1,x`, `lda ${sr}`, ...(windowed ? ['clc', `adc ${oy}`] : []), `sta ${wr}-1,x`, 'lda #0', `sta ${obj}`, 'rts',
    '@_pfexb', 'jmp _pfgo3',
    '@_pfex1', `sta ${q6}`, `lda ${ed}`, 'cmp #255', 'beq _pfex2', `cmp ${q6}`, 'beq _pfex2', 'jsr _pfrec', 'beq _pfex2',
    `ldx ${obj}`, 'lda #1', `sta ${pt}-1,x`, 'jmp _pfexf',
    '@_pfex2', `lda ${q6}`, `sta ${ed}`, 'tax', `lda ${ec}`, 'clc', 'adc _pfdx,x', `sta ${ec}`, `lda ${er}`, 'clc', 'adc _pfdy,x', `sta ${er}`,
    'rts',
    // _pfrec: the cell followed made the next corner (in the map's columns and rows); A 1 (Z clear) when that was the last kept.
    '@_pfrec', `ldx ${obj}`, 'lda _pfbase-1,x', 'clc', `adc ${cn}-1,x`, 'tay', `lda ${ec}`, ...(windowed ? ['clc', `adc ${ox}`] : []),
    `sta ${kc},y`, `lda ${er}`, ...(windowed ? ['clc', `adc ${oy}`] : []), `sta ${kr},y`, `inc ${cn}-1,x`, `lda ${cn}-1,x`, `cmp #${corners}`,
    'bcc _pfrec1', 'lda #1', 'rts', '@_pfrec1', 'lda #0', 'rts',
    // _pffind: object X (its p) waits for a search to _pfnx, _pfny (one of it going on is dropped: it starts again).
    '@_pffind', `lda ${nx}`, `sta ${gx},x`, `lda ${ny}`, `sta ${gy},x`, 'lda #1', `sta ${os},x`, `sta ${any}`, 'inx', 'txa', `cmp ${obj}`,
    'bne _pffd1', 'lda #0', `sta ${obj}`, '@_pffd1', 'rts',
    // _pfmove: object X's search to _pfnx, _pfny unless it is looking for or has a path to that place already (a Move to around walls that
    // runs every frame keeps its path): A 1 (kept) or 0.
    '@_pfmove', `lda ${os},x`, 'cmp #1', 'beq _pfmv1', 'cmp #2', 'bne _pfmv2', '@_pfmv1', `lda ${gx},x`, `cmp ${nx}`, 'bne _pfmv2', `lda ${gy},x`,
    `cmp ${ny}`, 'bne _pfmv2', 'lda #1', 'rts', '@_pfmv2', 'jsr _pffind', 'lda #0', 'rts',
    // _pfagain: object X's search again, to the same place (a walk at the end of a path cut short).
    '@_pfagain', 'lda #1', `sta ${os},x`, `sta ${any}`, 'rts',
    // _pfcorner: corner A (from 1) of object X's path: its place in _pfwx, _pfwy and A 1 (Z clear), or A 0 when it has none.
    '@_pfcorner', `sta ${q5}`, `lda ${os},x`, 'cmp #2', 'bne _pfcor0', `lda ${q5}`, 'beq _pfcor0', `lda ${cn},x`, `cmp ${q5}`, 'bcc _pfcor0',
    'lda _pfbase,x', 'clc', `adc ${q5}`, 'tay', 'dey', `lda ${kr},y`, 'pha', `lda ${kc},y`, 'tax', 'pla', 'tay', 'jsr _pfplace', 'lda #1', 'rts',
    '@_pfcor0', 'lda #0', 'rts',
    // _pfwinit: object X's walk from the cell it is on (its path just found, or found before by a Find path, asked 2026-12-29): A 0; or
    // 1 (Z clear) when that is not the cell its search started from (the object moved since), so that the walk searches again.
    '@_pfwinit', `stx ${q1}`, 'lda #0', `sta ${nw},x`, 'lda #255', `sta ${hd},x`, 'jsr _pfmcell', 'txa', `ldx ${q1}`,
    `cmp ${wc},x`, 'bne _pfwi1', 'tya', `cmp ${wr},x`, 'bne _pfwi2', 'lda #0', 'rts',
    '@_pfwi1', `sta ${wc},x`, 'tya', '@_pfwi2', `sta ${wr},x`, 'lda #1', 'rts',
    // _pfnext: object X's walk one cell on, toward its next corner (the corners it is at passed): A 0; or 1 past the last corner, 2 past the
    // last of a path cut short. _pfhd the way of the step.
    '@_pfnext', `stx ${q1}`,
    '@_pfnx1', `ldx ${q1}`, `lda ${ci},x`, `cmp ${cn},x`, 'bcc _pfnx0', 'jmp _pfnx9', '@_pfnx0', 'lda _pfbase,x', 'clc', `adc ${ci},x`, 'tay',
    `lda ${wc},x`, `sta ${q2}`, `lda ${wr},x`, `sta ${q3}`, `lda ${kc},y`, `cmp ${q2}`, 'bne _pfnx2', `lda ${kr},y`, `cmp ${q3}`, 'bne _pfnx2',
    `inc ${ci},x`, 'jmp _pfnx1',
    '@_pfnx2', ...numberedWay(1), `ldx ${q1}`, `sta ${hd},x`,
    // (q4 and q5 the signs, each 0, 1 or 2: the cell moved by them less 1.)
    `lda ${wc},x`, 'clc', `adc ${q4}`, 'sec', 'sbc #1', `sta ${wc},x`, `lda ${wr},x`, 'clc', `adc ${q5}`, 'sec', 'sbc #1', `sta ${wr},x`,
    'lda #0', 'rts',
    '@_pfnx9', `lda ${pt},x`, 'beq _pfnx10', 'lda #2', 'rts', '@_pfnx10', 'lda #1', 'rts',
    // _pfhere: object X (q1) at the cell it is on (q2, q3), its corners there passed: Y the next one's place in the corners and A 0, or
    // A 1 when none is left (or it has no path found).
    '@_pfhere', `stx ${q1}`, `lda ${os},x`, 'cmp #2', 'bne _pfhr9', 'jsr _pfmcell', `stx ${q2}`, `sty ${q3}`,
    '@_pfhr1', `ldx ${q1}`, `lda ${ci},x`, `cmp ${cn},x`, 'bcs _pfhr9', 'lda _pfbase,x', 'clc', `adc ${ci},x`, 'tay',
    `lda ${kc},y`, `cmp ${q2}`, 'bne _pfhr2', `lda ${kr},y`, `cmp ${q3}`, 'bne _pfhr2', `inc ${ci},x`, 'jmp _pfhr1',
    '@_pfhr2', 'lda #0', 'rts',
    '@_pfhr9', 'lda #1', 'rts',
    // _pfdirc: the way from the cell object X is on toward its next corner (255 none).
    '@_pfdirc', 'jsr _pfhere', 'beq _pfdc1', 'lda #255', 'rts', '@_pfdc1', ...numberedWay(2), 'rts',
    // _pflenc: the steps from the cell object X is on along its path (0 none); _pflenw: from cell q2, q3, object q1's next corner on.
    '@_pflenc', 'jsr _pfhere', 'beq _pflenw', 'lda #0', 'rts',
    '@_pflenw', 'lda #0', `sta ${q4}`, `ldx ${q1}`, `lda ${ci},x`, `sta ${q5}`,
    '@_pflw1', `ldx ${q1}`, `lda ${q5}`, `cmp ${cn},x`, 'bcs _pflw9', 'lda _pfbase,x', 'clc', `adc ${q5}`, 'tay',
    // (The larger of the two distances to the corner, added up: 255 at the most.)
    `lda ${kc},y`, 'sec', `sbc ${q2}`, 'bcs _pflw2', 'eor #$FF', 'adc #1', '@_pflw2', 'sta temp1',
    `lda ${kr},y`, 'sec', `sbc ${q3}`, 'bcs _pflw3', 'eor #$FF', 'adc #1', '@_pflw3', 'cmp temp1', 'bcs _pflw4', 'lda temp1', '@_pflw4',
    'clc', `adc ${q4}`, 'bcc _pflw5', 'lda #255', '@_pflw5', `sta ${q4}`,
    `lda ${kc},y`, `sta ${q2}`, `lda ${kr},y`, `sta ${q3}`, `inc ${q5}`, 'jmp _pflw1',
    '@_pflw9', `lda ${q4}`, 'rts',
  ];
};
