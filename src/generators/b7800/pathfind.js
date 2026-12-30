'use strict';

// Path finding on the Atari 7800 (asked 2026-12-28): the Find path block, the path blocks, and the "around walls" Move to (b7800/motion.js
// walks the path). A* (generators/pathfind-6502.js) over the cells of the map, a tile each: an object may stand on a cell when its box (the
// frame it is on when its search starts), put at the cell's top left, has no solid tile in it and is inside the map. With RAM on the
// cartridge (a ROM size that ends in RAM) the whole map is searched; without, the part of it the screen shows when the search starts (the
// window).
//
// A path is kept as its corners (asked 2026-12-28: "only the xy locations where direction needs to change"): the cells of the map where its
// direction changes, and the last one, at most PATH_CORNERS_7800 of them (fewer when many objects keep paths: all of them fit in 256
// bytes). A path that needs more stops at the last corner kept (_pfpt 1), and an object walking it searches again from there. Every object a
// path block names keeps a path, by its index p in the tables: _pfos its state (0 none, 1 waiting for its search or in it, 2
// found, 3 not found), _pfgx, _pfgy the place it goes to (as the blocks give it, on the screen), _pfcn the corners, _pfci the next one
// (passed by the object walking or moving there), _pfkc, _pfkr the corners themselves (from _pfbase p), _pfnw 1 for a path new since its
// walk last started, and its walk's cell _pfwc, _pfwr and way _pfhd. The grid of the search is scratch: one search at a time (_pfobj its
// p plus 1, 0 none), each object's in its turn.
//
// The search runs in the time the frame waits for the visible screen to end (B.visibleWait: the waits of the background, the score and
// the one before drawscreen), a small step at a time (starting a search, a step of A*, or a cell of the path followed to find its corners),
// and one step in the work of every frame (so it goes on when the frame has no time to wait). A few steps more in the short vertical blank
// would make the frame wait a whole screen more: a frame lost.
import {aStarAsm, pathCornerAsm, PATH_TABLES_6502, SIGN_DIRECTIONS} from '../pathfind-6502';
import {hasCartRam7800} from '../../hooks/rom-7800';
import {PATH_BEND_CHOICES, PATH_DIAGONAL_CHOICES} from '../../utils/pathfind';
import {PATH_BLOCK_TYPES, isAround} from '../bbasic/pathfind';

// The open list's size, with and without the cartridge's RAM.
const PATH_CAP_7800 = {cart: 127, console: 48};
// The corners a path keeps, with and without the cartridge's RAM (asked 2026-12-28).
const PATH_CORNERS_7800 = {cart: 32, console: 16};
const STATUS = {FOUND: 2, SEARCHING: 1, NONE: 3};

export default (Blockly, B) => {
  const {forBlock} = B;
  const value = (block, name, order) => B.valueToCode(block, name, order === undefined ? B.ORDER_NONE : order);
  const v = (name) => B.devVar(name);
  const notYet = (block, what) => new Error(`"${block.toString(40)}": ${what} is not on the Atari 7800 yet`);
  const nameOf = (block) => {
    const name = String(block.getFieldValue('OBJECT'));
    if (/^(player\d+|missile[01]|ball)$/.test(name)) return name;
    throw notYet(block, 'A path for a pool sprite');
  };
  // (A byte of object p's in a table of the paths, for asm.)
  const at = (name, p) => `${v(name)}+${p}`;

  // The program has the path routines once a block uses them (and the box tests' tables and _sprbox: b7800/solid.js); the object's index
  // in the paths' tables.
  B.usePath = function(name, slot) {
    this.pathUsed = true;
    this.useSolid();
    if (!this.pathObjects.has(name)) this.pathObjects.set(name, {p: this.pathObjects.size, slot});
    return this.pathObjects.get(name).p;
  };
  const pathOf = (block) => {
    const name = nameOf(block);
    return {name, p: B.usePath(name, B.slotOfName(block, name))};
  };

  // The asm lines of a wait (at `label`) for the visible screen to end (7800basic's visibleover 0): with path finding, the search's steps
  // in the meantime (_pfidle).
  B.visibleWait = function(label) {
    return this.pathUsed ? [`@${label}`, 'jsr _pfidle'] : [`@${label}`, 'lda visibleover', `bne ${label}`];
  };

  // The lines that start a search for the object (name, in `slot`) to x, y (bB expressions): it waits for its turn.
  B.pathFindLines = function(name, slot, x, y) {
    const p = this.usePath(name, slot);
    return [`${v('_pfnx')} = ${x}`, `${v('_pfny')} = ${y}`, 'asm', `ldx #${p}`, 'jsr _pffind', 'end'];
  };

  // The lines of an "around walls" Move to of the object (b7800/motion.js): a search to x, y, unless it has a path to that place already or
  // one being looked for (a Move to that runs every frame keeps its path; one after a Find path there walks the path it found, asked
  // 2026-12-29); its walk on.
  B.pathMoveLines = function(name, slot, x, y) {
    const p = this.usePath(name, slot);
    const walk = this.flagBit('motion', `walk_${name}`);
    // (Not walking, its walk is not going either: a path kept starts it as a new one does.)
    const kept = this.newLabel('walk');
    return [`${v('_pfnx')} = ${x}`, `${v('_pfny')} = ${y}`, 'asm', `ldx #${p}`, 'jsr _pfmove', `sta ${v('_pft')}`, 'end',
      `if ${v('_pft')} then goto ${kept}`, `${this.flagBit('motion', `walkgo_${name}`)} = 0`, `@${kept}`, `${walk} = 1`];
  };

  forBlock['path_find'] = function(block) {
    const name = nameOf(block);
    return B.pathFindLines(name, B.slotOfName(block, name), value(block, 'X', B.ORDER_ASSIGNMENT) || '0',
        value(block, 'Y', B.ORDER_ASSIGNMENT) || '0').join('\n') + '\n';
  };
  // (An asm test of the object's state: the lines `then` when it is `want`.)
  const whenState = (p, want, then) => {
    const skip = B.newLabel('path');
    return ['asm', `lda ${at('_pfos', p)}`, `cmp #${want}`, `bne ${skip}`, ...then, `@${skip}`, 'end'];
  };
  forBlock['path_status'] = function(block) {
    const {p} = pathOf(block);
    const result = B.preambleResult();
    const want = STATUS[block.getFieldValue('STATUS')] || STATUS.FOUND;
    return [[`${result} = 0`, ...whenState(p, want, ['lda #1', `sta ${result}`]), result].join('\n'), B.ORDER_ATOMIC];
  };
  // (The next step's way and the steps left: an object walking its path ("around walls" Move to) goes from cell to cell along it, so they are
  // its walk's (the way it goes, the steps from the cell it walks to); else from the cell the object is on, toward its next corner.)
  const walkOrCell = (block, none, walking, cell) => {
    const {name, p} = pathOf(block);
    const result = B.preambleResult();
    const [onCell, done] = [B.newLabel('path'), B.newLabel('path')];
    // (The assembly's labels are not the program's: each part's jumps stay in it.)
    return [[`${result} = ${none}`, `if !${B.flagBit('motion', `walkgo_${name}`)} then goto ${onCell}`,
      ...whenState(p, STATUS.FOUND, [...walking(p), `sta ${result}`]), `goto ${done}`,
      `@${onCell}`, 'asm', `ldx #${p}`, `jsr ${cell}`, `sta ${result}`, 'end', `@${done}`, result].join('\n'), B.ORDER_ATOMIC];
  };
  forBlock['path_direction'] = function(block) {
    return walkOrCell(block, 255, (p) => [`lda ${at('_pfhd', p)}`], '_pfdirc');
  };
  forBlock['path_length'] = function(block) {
    return walkOrCell(block, 0, (p) => [`ldx #${p}`, `stx ${v('_pfq1')}`, `lda ${at('_pfwc', p)}`, `sta ${v('_pfq2')}`, `lda ${at('_pfwr', p)}`,
      `sta ${v('_pfq3')}`, 'jsr _pflenw'], '_pflenc');
  };
  // (The corners, as scene points are read: how many, and the place on the screen of corner N, from 1, x or y: 0 past the last.)
  forBlock['path_corners'] = function(block) {
    const {p} = pathOf(block);
    const result = B.preambleResult();
    return [[`${result} = 0`, ...whenState(p, STATUS.FOUND, [`lda ${at('_pfcn', p)}`, `sta ${result}`]), result].join('\n'), B.ORDER_ATOMIC];
  };
  // (Nothing when no block of the workspace uses a path.)
  const pathsIn = (block) => block.workspace.getAllBlocks(false).some((other) => other.isEnabled() &&
    (PATH_BLOCK_TYPES.includes(other.type) || isAround(other)));
  forBlock['path_diagonal_cost'] = function(block) {
    if (!pathsIn(block)) return '';
    return `${v('_pfdk')} = ${(PATH_DIAGONAL_CHOICES[block.getFieldValue('COST')] || PATH_DIAGONAL_CHOICES.HALF).code}\n`;
  };
  forBlock['path_bend_cost'] = function(block) {
    if (!pathsIn(block)) return '';
    return `${v('_pfbk')} = ${PATH_BEND_CHOICES[block.getFieldValue('COST')] || 0}\n`;
  };
  forBlock['path_corner'] = function(block) {
    const {p} = pathOf(block);
    const result = B.preambleResult();
    const skip = B.newLabel('path');
    const axis = block.getFieldValue('AXIS') === 'Y' ? '_pfwy' : '_pfwx';
    return [[`${v('_pfnx')} = ${value(block, 'N', B.ORDER_ASSIGNMENT) || '1'}`, `${result} = 0`, 'asm', `ldx #${p}`, `lda ${v('_pfnx')}`,
      'jsr _pfcorner', `beq ${skip}`, `lda ${v(axis)}`, `sta ${result}`, `@${skip}`, 'end', result].join('\n'), B.ORDER_ATOMIC];
  };

  // The lines of a walking object's Move to (see b7800/motion.js): `before` runs before it moves toward _skx/_sky (its target is the
  // screen place of its walk's cell, _pfwc/_pfwr: put there first, and again each frame, as the view can scroll), `arrived` when it is
  // there: the next cell toward the next corner, or after the last a search again (a path cut short) or the end (the place it was given:
  // then it is a plain Move to). `skip` ends its frame's move.
  B.pathWalkLines = function(name, slot, skip) {
    const p = this.usePath(name, slot);
    const walk = B.flagBit('motion', `walk_${name}`);
    const going = B.flagBit('motion', `walkgo_${name}`);
    const seek = B.flagBit('motion', `seek_${name}`);
    const [tx, ty] = [v(`_skx${name}`), v(`_sky${name}`)];
    const t = v('_pft');
    const [stop, ready, way, last, start, end, on] = Array.from({length: 7}, () => this.newLabel('walk'));
    const before = [`if !${walk} then goto ${ready}`,
      // (Its path still being looked for: it waits; none: it stops. A new one: the walk starts again from the cell it is on.)
      'asm', `lda ${at('_pfos', p)}`, `sta ${t}`, 'end', `if ${t} = ${STATUS.SEARCHING} then goto ${skip}`,
      `if ${t} <> ${STATUS.FOUND} then goto ${stop}`,
      'asm', `lda ${at('_pfnw', p)}`, `sta ${t}`, 'end', `if ${t} <> 0 then goto ${start}`, `if ${going} then goto ${way}`,
      // (The walk from the cell it is on: off the cell the path was found from, a search again from there.)
      `@${start}`, 'asm', `ldx #${p}`, 'jsr _pfwinit', `sta ${t}`, 'end', `if ${t} = 0 then goto ${on}`, 'asm', `ldx #${p}`, 'jsr _pfagain', 'end',
      `${going} = 0`, `goto ${skip}`, `@${on}`, `${going} = 1`,
      `@${way}`, 'asm', `ldx ${at('_pfwc', p)}`, `ldy ${at('_pfwr', p)}`, 'jsr _pfplace', 'end', `${tx} = ${v('_pfwx')}`, `${ty} = ${v('_pfwy')}`,
      `goto ${ready}`,
      `@${stop}`, `${seek} = 0`, `${walk} = 0`, `${going} = 0`, `goto ${skip}`, `@${ready}`];
    const arrived = [`if !${walk} then goto ${last}`,
      'asm', `ldx #${p}`, 'jsr _pfnext', `sta ${t}`, 'end', `if ${t} = 0 then goto ${skip}`, `if ${t} = 1 then goto ${end}`,
      // (The last corner of a path cut short: a search again from here.)
      'asm', `ldx #${p}`, 'jsr _pfagain', 'end', `${going} = 0`, `goto ${skip}`,
      // (Past the last corner: the rest of the way to the place given, as a plain Move to.)
      `@${end}`, `${walk} = 0`, `${going} = 0`, 'asm', `lda ${at('_pfgx', p)}`, `sta ${tx}`, `lda ${at('_pfgy', p)}`, `sta ${ty}`, 'end',
      `goto ${skip}`, `@${last}`];
    return {before, arrived, bits: [walk, going]};
  };

  // ---------------------------------------------------------------- The program's part
  // {common, subroutines, tables}, or null when no block uses a path.
  B.pathProgram = function() {
    if (!this.pathUsed) return null;
    const data = this.backgroundData();
    const {shift} = data;
    const zoneShift = Math.log2(this.options.zoneHeight);
    const fine = this.fineScrollUsed();
    const whole = hasCartRam7800(this.options.romSize);
    const pow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));
    // (The window's size: the largest map with the cartridge's RAM, else the tiles a row of the screen draws and its rows.)
    const maps = data.backgrounds.map((background) => background.map7800 || {width: 0, height: 0});
    const width = pow2(whole ? Math.max(...maps.map((map) => map.width || 0), 1) : data.across + 1);
    const height = whole ? Math.max(...maps.map((map) => map.height || 0), 1) : data.rows;
    const cap = whole ? PATH_CAP_7800.cart : PATH_CAP_7800.console;
    const objects = [...this.pathObjects.values()];
    const count = objects.length;
    const corners = Math.min(whole ? PATH_CORNERS_7800.cart : PATH_CORNERS_7800.console, Math.floor(256 / count));
    const grid = this.devVar('_pfgrid', width * height);
    const [os, gx, gy, cn, ci, pt, nw, wc, wr, hd] = ['_pfos', '_pfgx', '_pfgy', '_pfcn', '_pfci', '_pfpt', '_pfnw', '_pfwc', '_pfwr', '_pfhd']
        .map((name) => this.devVar(name, count));
    const [kc, kr] = ['_pfkc', '_pfkr'].map((name) => this.devVar(name, count * corners));
    const [ox, oy, ww, wh, fw, fh, sc, sr, tc, tr, wx, wy, obj, any, ec, er, ed] =
      ['_pfox', '_pfoy', '_pfww', '_pfwh', '_pffw', '_pffh', '_pfsc', '_pfsr', '_pftc', '_pftr', '_pfwx', '_pfwy', '_pfobj', '_pfany',
        '_pfec', '_pfer', '_pfed'].map(v);
    const [cur, w, h, bl, bh, sxl, sxh, sy] = ['_bgcur', '_bgw', '_bgh', '_bgbl', '_bgbh', '_bgsxl', '_bgsxh', '_bgsy'].map(v);
    const [sbw, sbh] = ['_sbw', '_sbh'].map(v);
    const [sprx, spry] = ['_sprx', '_spry'].map(v);
    const fy = fine ? v('_bgfy') : null;
    const charToTile = data.bytes === 2 ? ['lsr'] : [];
    // (A of an x on the screen made the column of the map, and of a y the row: temp3 and temp4 hold the 16 bits.)
    const columnOfX = ['clc', `adc ${sxl}`, 'sta temp3', `lda ${sxh}`, 'adc #0', 'sta temp4', ...Array(shift).fill(['lsr temp4', 'ror temp3']).flat(),
      'lda temp4', 'beq _pfcx1_', 'lda #255', 'sta temp3', '@_pfcx1_', 'lda temp3'];
    const rowOfY = [...(fine ? ['clc', `adc ${fy}`, 'bcc _pfry1_', 'lda #255', 'rts', '@_pfry1_'] : []), ...Array(zoneShift).fill('lsr'), 'clc',
      `adc ${sy}`];
    const numbered = (lines, n) => lines.map((line) => line.replace(/_(pfcx1|pfry1)_/g, `_$1${n}`));
    const subroutines = ['rem The path finding (b7800/pathfind.js).', 'asm',
      ...aStarAsm({v, bytes: (name, size) => this.devVar(name, size), grid, width, cap, ok: '_pfok'}),
      // _pfidle: a wait for the visible screen to end, with steps of the search while it lasts (see the top).
      '@_pfidle', `lda ${obj}`, `ora ${any}`, 'beq _pfidle2', 'lda visibleover', 'beq _pfidlex', 'jsr _pfgo', 'jmp _pfidle',
      '@_pfidle2', 'lda visibleover', 'bne _pfidle2', '@_pfidlex', 'rts',
      // _pfbegin: the search of object X (its p): the window, its box in tiles, its cell and the target's, then _pfstart.
      '@_pfbegin', `lda ${cur}`, 'bne _pfb0', 'jmp _pfbno', '@_pfb0', `lda _pfslot-1,x`, 'tax', 'jsr _sprbox',
      ...(whole ? ['lda #0', `sta ${ox}`, `sta ${oy}`, `lda ${w}`, `sta ${ww}`, `lda ${h}`, `sta ${wh}`] :
        ['lda #0', ...numbered(columnOfX, 2), `sta ${ox}`, `lda ${sy}`, `sta ${oy}`,
          `lda ${w}`, 'sec', `sbc ${ox}`, `cmp #${width}`, 'bcc _pfb1', `lda #${width}`, '@_pfb1', `sta ${ww}`,
          `lda ${h}`, 'sec', `sbc ${oy}`, `cmp #${height}`, 'bcc _pfb2', `lda #${height}`, '@_pfb2', `sta ${wh}`]),
      // (The box in tiles, rounded up: at least one.)
      `lda ${sbw}`, 'clc', `adc #${2 ** shift - 1}`, ...Array(shift).fill('lsr'), 'bne _pfb3', 'lda #1', '@_pfb3', `sta ${fw}`,
      `lda ${sbh}`, 'clc', `adc #${this.options.zoneHeight - 1}`, ...Array(zoneShift).fill('lsr'), 'bne _pfb4', 'lda #1', '@_pfb4', `sta ${fh}`,
      `ldx ${obj}`, 'dex', 'jsr _pfcell', 'cpx #255', 'bne _pfb5', 'jmp _pfbno', '@_pfb5', `stx ${sc}`, `sty ${sr}`,
      `ldx ${obj}`, `lda ${gy}-1,x`, 'pha', `lda ${gx}-1,x`, ...numbered(columnOfX, 3), 'sec', `sbc ${ox}`, 'bcc _pfbno1', `cmp ${ww}`,
      'bcs _pfbno1', `sta ${tc}`, 'pla', ...numbered(rowOfY.map((line) => (line === 'rts' ? 'jmp _pfbno' : line)), 3), 'sec', `sbc ${oy}`,
      'bcc _pfbno', `cmp ${wh}`, 'bcs _pfbno', `sta ${tr}`,
      `ldx ${obj}`, 'lda #0', `sta ${cn}-1,x`, `sta ${ci}-1,x`, `sta ${pt}-1,x`,
      `lda ${sc}`, `sta ${ec}`, `lda ${sr}`, `sta ${er}`, 'lda #255', `sta ${ed}`, 'jmp _pfstart',
      '@_pfbno1', 'pla', '@_pfbno', 'jmp _pfgo3',
      // _pfok: whether the object may stand on cell X, Y of the window: its box, a tile each _pffw across and _pffh down from the cell's map
      // place, inside the map and with no solid tile in it.
      '@_pfok', 'txa', 'clc', `adc ${ox}`, 'sta temp3', 'tya', 'clc', `adc ${oy}`, 'sta temp4', `lda ${fh}`, 'sta temp5',
      '@_pfok1', 'lda temp4', `cmp ${h}`, 'bcs _pfokno', 'sta temp8', 'lda #0', 'ldx #8', 'lsr temp8', '@_pfokm', 'bcc _pfokm1', 'clc',
      `adc ${w}`, '@_pfokm1', 'ror', 'ror temp8', 'dex', 'bne _pfokm', 'sta temp9', 'lda temp8', 'clc', `adc ${bl}`, 'sta temp8', 'lda temp9',
      `adc ${bh}`, 'sta temp9', 'ldy temp3', `lda ${fw}`, 'sta temp6',
      '@_pfok2', `cpy ${w}`, 'bcs _pfokno', 'lda (temp8),y', ...charToTile, 'tax', 'lda _tilesolid,x', 'bne _pfokno', 'iny', 'dec temp6',
      'bne _pfok2', 'inc temp4', 'dec temp5', 'bne _pfok1', 'lda #1', 'rts',
      '@_pfokno', 'lda #0', 'rts',
      // _pfmcell: the cell of the map object X (its p) is on (its x and y made a column and row of the map): X and Y (255 past the map's 256).
      '@_pfmcell', 'lda _pfslot,x', 'tax', `lda ${spry},x`, 'pha', `lda ${sprx},x`, ...numbered(columnOfX, 1), 'tax', 'pla',
      ...(fine ? ['clc', `adc ${fy}`, 'bcc _pfmc1', 'ldy #255', 'rts', '@_pfmc1'] : []), ...Array(zoneShift).fill('lsr'), 'clc', `adc ${sy}`,
      'tay', 'rts',
      // _pfcell: the same in the window: X and Y, or X 255 when it is outside the window.
      '@_pfcell', 'jsr _pfmcell', 'cpy #255', 'beq _pfcelln', 'txa', 'sec', `sbc ${ox}`, 'bcc _pfcelln', `cmp ${ww}`, 'bcs _pfcelln', 'tax',
      'tya', 'sec', `sbc ${oy}`, 'bcc _pfcelln', `cmp ${wh}`, 'bcs _pfcelln', 'tay', 'rts',
      '@_pfcelln', 'ldx #255', 'rts',
      // _pfplace: the place on the screen of cell X, Y of the map (its top left): _pfwx, _pfwy (0 or 255 past the edges).
      '@_pfplace', 'stx temp3', 'lda #0', 'sta temp4', ...Array(shift).fill(['asl temp3', 'rol temp4']).flat(),
      'lda temp3', 'sec', `sbc ${sxl}`, 'sta temp3', 'lda temp4', `sbc ${sxh}`, 'bcs _pfpl1', 'lda #0', 'sta temp3', 'beq _pfpl2',
      '@_pfpl1', 'beq _pfpl2', 'lda #255', 'sta temp3', '@_pfpl2', 'lda temp3', `sta ${wx}`,
      'tya', 'sec', `sbc ${sy}`, 'bcs _pfpl3', 'lda #0', 'beq _pfpl5', '@_pfpl3', 'sta temp3', 'lda #0',
      'sta temp4', ...Array(zoneShift).fill(['asl temp3', 'rol temp4']).flat(), 'lda temp3',
      ...(fine ? ['sec', `sbc ${fy}`, 'sta temp3', 'lda temp4', 'sbc #0', 'sta temp4', 'bcs _pfpl4', 'lda #0', 'beq _pfpl5', '@_pfpl4',
        'lda temp3'] : []),
      'ldx temp4', 'beq _pfpl5', 'lda #255', '@_pfpl5', `sta ${wy}`, 'rts',
      ...pathCornerAsm({v, arrays: {os, gx, gy, cn, ci, pt, nw, wc, wr, hd, kc, kr}, count, corners, windowed: true}),
      'end'];
    const common = ['gosub _pfrunb'];
    subroutines.push('@_pfrunb', 'asm', 'jsr _pfgo', 'end', 'return');
    const tables = [...PATH_TABLES_6502, ['_pfsdir', SIGN_DIRECTIONS], ['_pfslot', objects.map((object) => object.slot)],
      ['_pfbase', objects.map((object) => object.p * corners)]];
    return {common, subroutines, tables};
  };
};
