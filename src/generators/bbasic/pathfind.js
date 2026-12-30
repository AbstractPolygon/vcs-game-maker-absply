'use strict';

// Path finding on the 2600 (asked 2026-12-28): the Find path block, the path blocks and the "around walls" Move to. A path goes round the lit
// playfield pixels, in 8 directions (no corner of a wall cut), the object's whole box kept clear; it is kept as its corners (the cells where
// its way changes, and the last), at most PATH_CORNERS_2600 of them: one that needs more stops at the last corner kept, and an object walking
// it searches again from there. Every object a path block names keeps a path (its index p in the tables), the searches one at a time in turn.
//
// The cells: a grid over the playfield the screen shows, a cell `cw` playfield columns wide and `ch` rows tall (as fine as the grid's bytes
// allow). An object stands on a cell at the place the tables give (x: the cell's left column, from the object's x offset; y: _pfry, the
// cell's first row on DPC+ and PXE, where y is the top line, its last row on the standard kernel, where y is the bottom), and may when the
// box test of the playfield (pf-box-sub.js, the same the collision blocks use, so every kernel's rows, columns and scrolling are its) finds
// its box there clear. A step is a whole cell, so the box going from one clear place to the next stays in the two boxes (and for a diagonal
// in the four, both cells beside it clear too). An object off the cells' places (where it starts, the place it goes to) is at the nearest cell.
//
// PXE: A* (generators/pathfind-6502.js) with the walls found first, a cell a step (each a box test); every byte of the paths in the Display
// RAM (its extended RAM), named with dim. The search runs at the end of the frame's code, a step at a time while the frame's budget of the
// coprocessor's time lasts (PXE_PATH_BUDGET; INTIM is not the timer there, see pf-draw.js).
import {aStarAsm, gridRowTables, pathCornerAsm, PATH_TABLES_6502, SIGN_DIRECTIONS} from '../pathfind-6502';
import {callPfBox, PF_BOX_X, PF_BOX_Y, PF_BOX_HIT} from './pf-box-sub';
import {useConfigurationStorage} from '../../hooks/project';
import {isPxe, pfShownColumns, pfWidthOf, PF_NARROW_WIDTH} from '../../utils/pxe';
import {effectiveBackgroundRows} from '../../blocks/background';
import {dpcPlusRowLinesFor, missileBallPfXOffset} from '../../utils/playfield-coords';
import {pxeExtendedRamUsed} from './offset-pxe';
import {PATH_BEND_CHOICES, PATH_DIAGONAL_CHOICES} from '../../utils/pathfind';

export const PATH_BLOCK_TYPES = ['path_find', 'path_status', 'path_direction', 'path_length', 'path_corners', 'path_corner'];
const STATUS = {FOUND: 2, SEARCHING: 1, NONE: 3};
// The corners a path keeps (asked 2026-12-28: 8 on the 2600).
export const PATH_CORNERS_2600 = 8;
// PXE: the most bytes of the grid, and the open list's size (the most, and the least it is made when the Display RAM has no room; a
// full list leaves new entries out, so a search can miss a path: it is made as big as the room allows). At most 126: its heap's levels
// then stay 6, so taking a cell costs at most 93 of the budget, see PXE_PATH_COSTS.
const GRID_BYTES_PXE = 256;
const PATH_CAP_PXE = {most: 96, least: 16};
// PXE: the coprocessor's time a frame's steps may take, in units of 1024 of its cycles (the Draw blocks' engine's, PXE_STEP_BUDGET in
// pf-draw.js: with its blocks in the project too, the two take turns, a frame each, while a search runs, so a frame never has both), and
// what a step of each kind takes at the most: starting a search, a cell's walls (a box test), taking a cell of the open list, putting one
// of its neighbors in, a cell of the path followed for its corners. A step runs when the budget has the most it can take (its kind's cost
// and, taking a cell or putting one in, a level's more for each level of the open list's heap); then what it did is taken off: its kind's
// cost and a level's for each level its entry moved (_pflv), a wall step's less when the cell was clear. So a frame never takes more than
// the budget, and the steps that did little leave room for more.
const PXE_PATH_BUDGET = 96;
// [the cost, a level's more], in units of 1024 cycles. Measured with tests/emulator/pxepathcost.cjs GROUP=1 on path_pxe.vcsgm with each
// Set path diagonal cost and a bend cost (2026-12-29, the most of each kind in ARM cycles: begin 26.2K; expand 25.5K, 37.6K, 49.8K, 59.0K,
// 71.5K, 74.7K at 0 to 5 levels; scan 45.8K; push 29.2K, 34.5K, 40.1K, 46.5K, 53.5K, 59.6K; corner 14.2K), a little over.
const PXE_PATH_COSTS = {begin: [26, 0], expand: [27, 11], scan: [47, 0], push: [29, 6], corner: [15, 0]};
// (The kinds in the order of the tables _pfchb and _pfchl; a wall step, kind 1, has the object's cost, see pxeWallCosts.)
const PATH_COST_KINDS = ['begin', 'wall', 'expand', 'scan', 'push', 'corner'];
// A wall step's cost for an object (PXE): its box test reads the playfield a row and a byte at a time (the coprocessor's functions), so it
// takes about 21K cycles and 4.6K more for each row and byte its box covers (measured as above, a 16 and a 40 line sprite: 25.2K and
// 34.4K at the most when the cell was clear, 36.2K when it was a wall). [clear, wall] in units of 1024 cycles: the rows of the tallest picture
// a player can show (a missile or the ball: every row, as its height may be any), and 2 bytes (a box up to 32 pixels wide).
const pxeWallCosts = (B, object, g, lines) => {
  const height = /^player/.test(object.name) ? B.dpcPlusSpriteLines(object.name) : g.rows * g.ch * lines;
  const clear = 22 + 5 * Math.max(1, Math.ceil(height / lines)) * 2;
  return [Math.min(255, clear), Math.min(255, clear + 12)];
};
const PATH_SUBROUTINE = '_pth_program';
// The bytes that hold the values the path blocks read (four, so that each value of a statement has a byte of it).
const RESULT_SLOTS = 4;

const configOf = () => (useConfigurationStorage() || {}).value || {};
export const isAround = (block) => block.type === 'object_seek_to' && !!block.getField('AROUND') && block.getFieldValue('AROUND') === 'TRUE';
const OBJECT_NAME = /^(player(\d|1[0-6])|missile[01]|ball)$/;

// The objects the path blocks of a project name, in the order they are first named: [{name, walks}] (walks: an "around walls" Move to of it).
export const pathObjectsOf = (blocks) => {
  const objects = new Map();
  blocks.filter((block) => block.isEnabled() && (PATH_BLOCK_TYPES.includes(block.type) || isAround(block))).forEach((block) => {
    const name = String(block.getFieldValue('OBJECT'));
    if (!OBJECT_NAME.test(name)) return;
    const entry = objects.get(name) || {name, walks: false};
    entry.walks = entry.walks || isAround(block);
    objects.set(name, entry);
  });
  return [...objects.values()];
};

const kernelOf = (config) => (isPxe(config) ? 'pxe' : config.kernel === 'dpcplus' ? 'dpcplus' : 'standard');

// The cells of the kernel: columns and rows of the grid, the playfield columns (cw) and rows (ch) of a cell, the shift of a cell's x (its
// width in pixels, 4 a column), each row's y (_pfry: its first line, so that an object as tall as a cell fits it) and the y between a row and
// the next (_pfym, the nearest row of a y).
const geometryOf = (config, kernel, gridBytes) => {
  const columns = kernel === 'standard' ? 32 : pfShownColumns(config);
  const pfRows = Math.max(1, effectiveBackgroundRows(config));
  let cw = 1;
  let ch = 1;
  const cells = () => Math.ceil(columns / cw) * Math.ceil(pfRows / ch);
  while (cells() > gridBytes && (cw < 4 || ch < 8)) {
    if (cw < 2 || (ch >= 8 && cw < 4)) cw *= 2;
    else ch *= 2;
  }
  const cols = Math.ceil(columns / cw);
  const rows = Math.ceil(pfRows / ch);
  const lines = dpcPlusRowLinesFor(config);
  const rowY = Array.from({length: rows}, (_, r) => Math.min(255, Math.round(r * ch * lines)));
  const mid = rowY.slice(1).map((y, r) => Math.floor((rowY[r] + y) / 2));
  return {cols, rows, cw, ch, shift: Math.log2(4 * cw), rowY, mid};
};

// The x of an object at a cell's left column: the box test's left edge of the object (x less its offset) at the column's left.
const xOffsetOf = (config, name) => {
  const wide = pfWidthOf(config) !== PF_NARROW_WIDTH ? 16 : 0;
  const offset = /^player/.test(name) ? (config.kernel === 'dpcplus' ? 16 : 17) : missileBallPfXOffset(config, name);
  return Math.max(0, offset - wide);
};

// The bytes of the paths: [name, count] (a name the tables' first byte).
const pathBytes = ({count, corners, gridSize, cap, walkers}) => [
  ...['pthos', 'pthgx', 'pthgy', 'pthcn', 'pthci', 'pthpt', 'pthnw', 'pthwc', 'pthwr', 'pthhd', ...(walkers ? ['pthwk'] : [])].map((name) => [name, count]),
  ['pthkc', count * corners], ['pthkr', count * corners], ['pthgrid', gridSize], ...['pthhf', 'pthhg', 'pthhc', 'pthhr', 'pthhd2'].map((name) => [name, cap]),
  ...['st', 'sc', 'sr', 'tc', 'tr', 'ww', 'wh', 'hn', 'c', 'r', 'g', 'd', 'm', 'nc', 'nr', 'nf', 'ng', 'ndir', 'i', 'hi', 't', 'k', 'len', 'cl', 'cx',
    'obj', 'any', 'tk', 'lv', 'kd', 'dk', 'de', 'ov', 'bk', 'ec', 'er', 'ed', 'nx', 'ny', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'wx', 'wy', 'pp', 'bud', 'cst']
      .map((name) => [`pth${name}`, 1]),
  ...Array.from({length: RESULT_SLOTS}, (_, k) => [`pthv${k}`, 1]),
];

// The plan of a project's paths (made in init, before the variables are handed out): null with no path block, else the objects, the
// kernel, the cells, and on PXE the place of each byte. `taken`: the Display RAM bytes other parts of the program have (the Draw blocks'
// queue, the Playfield offset's bytes). An error (a kernel the paths are not on yet, no room) is kept for the blocks to give.
export const planPaths = (blocks, taken = []) => {
  const objects = pathObjectsOf(blocks);
  if (!objects.length) return null;
  const config = configOf();
  const kernel = kernelOf(config);
  const plan = {kernel, objects, config, walkers: objects.some((object) => object.walks)};
  if (kernel !== 'pxe') {
    plan.error = `The path blocks are not on the ${kernel === 'dpcplus' ? 'DPC+' : 'standard'} kernel yet (only PXE so far)`;
    return plan;
  }
  const geometry = geometryOf(config, kernel, GRID_BYTES_PXE);
  const used = pxeExtendedRamUsed(blocks);
  taken.forEach((at) => used.add(at));
  const count = objects.length;
  // (The runs of free bytes from $0400 to $06FF: [start, length]. The other parts' bytes may lie between them, the Draw blocks' queue.)
  const runs = [];
  for (let at = 0x400; at <= 0x6ff; at++) {
    if (used.has(at)) continue;
    const last = runs[runs.length - 1];
    if (last && last[0] + last[1] === at) last[1]++;
    else runs.push([at, 1]);
  }
  // (Each array in one run, the biggest first, each in the run with the least room that holds it.)
  const placeAll = (bytes) => {
    const left = runs.map((run) => [...run]);
    const places = {};
    const order = [...bytes].sort((a, b) => b[1] - a[1]);
    for (const [name, n] of order) {
      const fits = left.filter((run) => run[1] >= n).sort((a, b) => a[1] - b[1])[0];
      if (!fits) return null;
      places[name] = fits[0];
      fits[0] += n;
      fits[1] -= n;
    }
    return places;
  };
  for (let cap = PATH_CAP_PXE.most; cap >= PATH_CAP_PXE.least; cap -= 8) {
    const bytes = pathBytes({count, corners: PATH_CORNERS_2600, gridSize: geometry.cols * geometry.rows, cap, walkers: plan.walkers});
    const places = placeAll(bytes);
    if (places) return {...plan, geometry, cap, corners: PATH_CORNERS_2600, places, bytes};
  }
  plan.error = 'There is no room in the Display RAM for the paths (they need about 600 bytes of it)';
  return plan;
};

// The dim lines of the plan's bytes.
export const pathDims = (plan) => (!plan || plan.error ? [] : plan.bytes.map(([name]) =>
  `  dim ${name} = $${plan.places[name].toString(16).toUpperCase().padStart(4, '0')}  ; path finding (Display RAM)`));

export default (Blockly) => {
  const bb = () => Blockly.BBasic;
  const planOf = (block) => {
    const plan = bb().pathPlan;
    if (!plan) throw new Error(`"${block.toString(40)}": the path blocks were not found before the build`);
    if (plan.error) throw new Error(`"${block.toString(40)}": ${plan.error}.`);
    return plan;
  };
  const pathOf = (block) => {
    const plan = planOf(block);
    const name = String(block.getFieldValue('OBJECT'));
    const p = plan.objects.findIndex((object) => object.name === name);
    if (p < 0) throw new Error(`"${block.toString(40)}": a path for ${name} is not on the 2600 (players, missiles and the ball only)`);
    registerPathProgram(Blockly);
    return {plan, name, p};
  };
  const call = (label) => `gosub ${label}${bb().bankJumpSuffix(bb().getCurrentBank(), bb().getSubroutineBank(PATH_SUBROUTINE))}`;
  const value = (block, name, fallback) => bb().valueToCode(block, name, bb().ORDER_ASSIGNMENT) || fallback;
  let slot = 0;
  const resultSlot = () => `pthv${(slot++) % RESULT_SLOTS}`;

  // The lines that start a search for object p to x, y (bB expressions).
  bb().pathFindLines = (p, x, y) => [`pthnx = ${x}`, `pthny = ${y}`, `temp1 = ${p}`, call('_pthfind')];

  Blockly.BBasic.forBlock['path_find'] = function(block) {
    const {p} = pathOf(block);
    return bb().pathFindLines(p, value(block, 'X', '0'), value(block, 'Y', '0')).join('\n') + '\n';
  };
  Blockly.BBasic.forBlock['path_status'] = function(block) {
    const {p} = pathOf(block);
    const want = STATUS[block.getFieldValue('STATUS')] || STATUS.FOUND;
    return [`pthos[${p}] = ${want}`, bb().ORDER_RELATIONAL];
  };
  // (A routine's answer for object p: temp1 is p going in, the answer coming back, kept in a result byte.)
  const answer = (p, label, more = []) => {
    const result = resultSlot();
    return [[...more, `temp1 = ${p}`, call(label), `${result} = temp1`, result].join('\n'), bb().ORDER_ATOMIC];
  };
  Blockly.BBasic.forBlock['path_direction'] = function(block) {
    return answer(pathOf(block).p, '_pthdir');
  };
  Blockly.BBasic.forBlock['path_length'] = function(block) {
    return answer(pathOf(block).p, '_pthlen');
  };
  Blockly.BBasic.forBlock['path_corners'] = function(block) {
    const {p} = pathOf(block);
    const result = resultSlot();
    return [[`${result} = 0`, `if pthos[${p}] = ${STATUS.FOUND} then ${result} = pthcn[${p}]`, result].join('\n'), bb().ORDER_ATOMIC];
  };
  Blockly.BBasic.forBlock['path_corner'] = function(block) {
    const {p} = pathOf(block);
    return answer(p, '_pthcorner', [`temp2 = ${value(block, 'N', '1')}`, `temp3 = ${block.getFieldValue('AXIS') === 'Y' ? 1 : 0}`]);
  };
  // (Nothing without a path block, or on a kernel the paths are not on: their blocks give its error.)
  Blockly.BBasic.forBlock['path_diagonal_cost'] = function(block) {
    const plan = bb().pathPlan;
    if (!plan || plan.error) return '';
    return `pthdk = ${(PATH_DIAGONAL_CHOICES[block.getFieldValue('COST')] || PATH_DIAGONAL_CHOICES.HALF).code}\n`;
  };
  Blockly.BBasic.forBlock['path_bend_cost'] = function(block) {
    const plan = bb().pathPlan;
    if (!plan || plan.error) return '';
    return `pthbk = ${PATH_BEND_CHOICES[block.getFieldValue('COST')] || 0}\n`;
  };

  // An "around walls" Move to of object `name` (sprites.js object_seek_to): its target is set as for any Move to (tx, ty); then a search
  // for it starts, unless the object has a path to the same place already, or one being looked for (a Move to that runs every frame
  // keeps its path; one after a Find path there walks the path it found, asked 2026-12-29). Another Move to of an object that walks stops
  // its walk.
  bb().pathMoveLines = (name, around, tx, ty) => {
    const plan = bb().pathPlan;
    if (!plan || plan.error) return [];
    const p = plan.objects.findIndex((object) => object.name === name);
    if (p < 0 || !plan.objects[p].walks) return [];
    registerPathProgram(Blockly);
    if (!around) return [`pthwk[${p}] = 0`];
    // (A new search, or a path kept while it was not walking: its walk starts when the path is found.)
    return [`pthnx = ${tx}`, `pthny = ${ty}`, `temp1 = ${p}`, call('_pthmove'), `if temp1 = 0 then pthwk[${p}] = 1`,
      `if pthwk[${p}] = 0 then pthwk[${p}] = 1`];
  };

  // The lines of a walking object's Move to in the seek checks (sprites.js generateSeekChecks): `before` runs before it moves toward its
  // target (tx, ty: the place of its walk's cell, put there each frame), `arrived` when it is there: the next cell toward the next corner,
  // after the last of a path cut short a search again, after the last the place it was given (then it is a plain Move to). `done` ends the
  // frame's move; `stop` lines stop its Move to (no path).
  bb().pathWalkLines = (name, {tx, ty, done, stop, id}) => {
    const plan = bb().pathPlan;
    if (!plan || plan.error) return null;
    const p = plan.objects.findIndex((object) => object.name === name);
    if (p < 0 || !plan.objects[p].walks) return null;
    registerPathProgram(Blockly);
    const l = (part) => `_pthwk_${name}_${id}_${part}`;
    const before = [`if pthwk[${p}] = 0 then goto ${l('ready')}`,
      // (Its path still being looked for: it waits; none: it stops. A new one: the walk starts again from the cell it is on.)
      `if pthos[${p}] = ${STATUS.SEARCHING} then goto ${done}`, `if pthos[${p}] <> ${STATUS.FOUND} then goto ${l('stop')}`,
      `if pthnw[${p}] then goto ${l('start')}`, `if pthwk[${p}] = 2 then goto ${l('way')}`,
      // (The walk from the cell it is on: off the cell the path was found from, a search again from there.)
      l('start'), `temp1 = ${p}`, call('_pthwinit'), `if temp1 = 0 then goto ${l('on')}`, `temp1 = ${p}`, call('_pthagain'),
      `pthwk[${p}] = 1`, `goto ${done}`, l('on'), `pthwk[${p}] = 2`,
      l('way'), `temp1 = ${p}`, call('_pthplace'), `${tx} = pthwx`, `${ty} = pthwy`, `goto ${l('ready')}`,
      l('stop'), `pthwk[${p}] = 0`, ...stop, `goto ${done}`, l('ready')];
    const arrived = [`if pthwk[${p}] = 0 then goto ${l('real')}`, `temp1 = ${p}`, call('_pthnext'), `if temp1 = 0 then goto ${done}`,
      `if temp1 = 1 then goto ${l('end')}`,
      // (The last corner of a path cut short: a search again from here.)
      `temp1 = ${p}`, call('_pthagain'), `pthwk[${p}] = 1`, `goto ${done}`,
      // (Past the last corner: the rest of the way to the place given, as a plain Move to.)
      l('end'), `pthwk[${p}] = 0`, `${tx} = pthgx[${p}]`, `${ty} = pthgy[${p}]`, `goto ${done}`, l('real')];
    return {before, arrived};
  };

  // The steps of the searches at the end of the frame's code (in the template after the Draw blocks' steps): '' with no path block.
  bb().generatePathStep = () => {
    const plan = bb().pathPlan;
    if (!plan || plan.error) return '';
    registerPathProgram(Blockly);
    // (With the Draw blocks: pthtk 1 for a frame of the paths, when the Draw blocks' steps are left out, see pathFrameGuard.)
    const turns = bb().pfDraw ? [' pthtk = pthtk ^ 1', ' if pthtk{0} then goto _pth_idle'] : [];
    return [` if pthobj = 0 && pthany = 0 then ${turns.length ? 'pthtk = 0 : ' : ''}goto _pth_idle`, ...turns, ` ${call('_pthstep')}`, '_pth_idle']
        .join('\n');
  };
  // The line the Draw blocks' steps start with (pf-draw.js generatePfDrawStep): none on a frame of the paths.
  bb().pathFrameGuard = (idle) => {
    const plan = bb().pathPlan;
    return plan && !plan.error ? [` if pthtk{0} then goto ${idle}`] : [];
  };
};

// The program's part: one subroutine (so all of it is in one bank), the routines in assembly and the entries the blocks go to with a gosub.
const registerPathProgram = (Blockly) => {
  const B = Blockly.BBasic;
  if (B.subroutines[PATH_SUBROUTINE]) return;
  const plan = B.pathPlan;
  const {geometry: g, objects, cap, corners, config} = plan;
  const count = objects.length;
  const v = (name) => `pth${name.replace(/^_pf/, '')}`;
  const arrays = {os: 'pthos', gx: 'pthgx', gy: 'pthgy', cn: 'pthcn', ci: 'pthci', pt: 'pthpt', nw: 'pthnw', wc: 'pthwc', wr: 'pthwr',
    hd: 'pthhd', kc: 'pthkc', kr: 'pthkr'};
  const resolveVar = (canonicalName) => B.nameDB_.getName(canonicalName, Blockly.Names.DEVELOPER_VARIABLE_TYPE);
  const [boxX, boxY, boxHit] = [PF_BOX_X, PF_BOX_Y, PF_BOX_HIT].map(resolveVar);
  const [obj, any, st, cl, k, sc, sr, tc, tr, ec, er, ed, ww, wh, pp, wx, wy, bud, cst, q1, q2, q3] =
    ['obj', 'any', 'st', 'cl', 'k', 'sc', 'sr', 'tc', 'tr', 'ec', 'er', 'ed', 'ww', 'wh', 'pp', 'wx', 'wy', 'bud', 'cst', 'q1', 'q2', 'q3']
        .map((name) => `pth${name}`);
  const half = 2 * g.cw;
  const shiftRight = Array(g.shift).fill('lsr');
  const shiftLeft = Array(g.shift).fill('asl');
  // (The heap's direction array is pthhd2: pthhd is the walks' way.)
  const heapNames = {_pfhf: 'pthhf', _pfhg: 'pthhg', _pfhc: 'pthhc', _pfhr: 'pthhr', _pfhd: 'pthhd2'};
  const search = aStarAsm({v, bytes: (name) => heapNames[name], grid: 'pthgrid', width: g.cols, cap, ok: '_pfok', prepass: true, rows: g.rows});
  const budget = PXE_PATH_BUDGET;
  const asm = ['asm',
    ...search,
    ...pathCornerAsm({v, arrays, count, corners}),
    // _pfbegin: the search of object X (its p + 1): its cell and its target's (none past the cells), then _pfstart.
    '@_pfbegin', 'dex', `stx ${pp}`, `lda #${g.cols}`, `sta ${ww}`, `lda #${g.rows}`, `sta ${wh}`, 'jsr _pfmcell', 'cpy #255', 'bne _pfbg1', 'jmp _pfgo3',
    '@_pfbg1', `stx ${sc}`, `sty ${sr}`, `ldx ${pp}`, 'lda pthgy,x', 'tay', 'lda pthgx,x', 'jsr _pfxy', `stx ${tc}`, `sty ${tr}`,
    `ldx ${obj}`, 'lda #0', 'sta pthcn-1,x', 'sta pthci-1,x', 'sta pthpt-1,x', `lda ${sc}`, `sta ${ec}`, `lda ${sr}`, `sta ${er}`, 'lda #255',
    `sta ${ed}`, 'jmp _pfstart',
    // _pfmcell: the cell object X (its p) is on: X and Y.
    '@_pfmcell', `stx ${pp}`,
    ...objects.flatMap((object, p) => [...(count > 1 ? [`cpx #${p}`, `bne _pfmc${p}`] : []), `lda ${object.name}x`, `ldy ${object.name}y`,
      'jmp _pfxy', ...(count > 1 ? [`@_pfmc${p}`] : [])]),
    'ldy #255', 'rts',
    // _pfxy: the nearest cell of the place A, Y for object _pthpp: X and Y.
    '@_pfxy', 'sty temp3', `ldx ${pp}`, 'sec', 'sbc _pfxo,x', 'bcs _pfxy1', 'lda #0', '@_pfxy1', 'clc', `adc #${half}`, 'bcc _pfxy2', 'lda #255',
    '@_pfxy2', ...shiftRight, `cmp #${g.cols}`, 'bcc _pfxy3', `lda #${g.cols - 1}`, '@_pfxy3', 'sta temp4',
    'ldx #0', '@_pfxy4', `cpx #${g.rows - 1}`, 'bcs _pfxy5', 'lda temp3', 'cmp _pfym,x', 'bcc _pfxy5', 'inx', 'jmp _pfxy4',
    '@_pfxy5', 'txa', 'tay', 'ldx temp4', 'rts',
    // _pfplace: the place of cell X, Y for object _pthpp: _pthwx, _pthwy.
    '@_pfplace', 'lda _pfry,y', `sta ${wy}`, 'txa', ...shiftLeft, 'clc', `ldx ${pp}`, 'adc _pfxo,x', `sta ${wx}`, 'rts',
    // _pfok: whether the searching object may stand on cell X, Y: its box test at the cell's place (_pthokb), A 1 (Z clear) or 0.
    '@_pfok', 'txa', 'pha', `ldx ${obj}`, 'dex', `stx ${pp}`, 'pla', 'tax', 'jsr _pfplace', `lda ${wx}`, `sta ${boxX}`, `lda ${wy}`, `sta ${boxY}`,
    'jsr ._pthokb', `lda ${boxHit}`, 'beq _pfok1', 'lda #0', 'rts', '@_pfok1', 'lda #1', 'rts',
    // _pfcost: the most the next step can take, in A (see PXE_PATH_COSTS): its kind in pthkd (X), the heap's levels in pthlv.
    '@_pfcost', 'lda #0', 'sta pthlv', 'ldx #0', `lda ${obj}`, 'beq _pfcs9', 'ldx #5', `lda ${st}`, 'cmp #1', 'bne _pfcs9', `lda ${cl}`,
    'beq _pfcs6', 'lda #1', 'sta pthkd', `ldx ${obj}`, 'lda _pfwl-1,x', 'rts', '@_pfcs6', 'ldx #3', `lda ${k}`, 'cmp #10', 'beq _pfcs9', 'ldx #2', 'cmp #0', 'beq _pfcs7', 'ldx #4',
    // (The levels of a heap of _pfhn + 1 entries: the bits of it past the first.)
    '@_pfcs7', 'lda pthhn', 'clc', 'adc #1', '@_pfcs8', 'lsr', 'beq _pfcs9', 'inc pthlv', 'jmp _pfcs8',
    '@_pfcs9', 'stx pthkd',
    // _pfchg: the cost of a step of kind X with pthlv levels, in A (255 at the most).
    '@_pfchg', 'lda _pfchb,x', 'ldy pthlv', 'beq _pfchx', '@_pfch1', 'clc', 'adc _pfchl,x', 'bcs _pfchs', 'dey', 'bne _pfch1', '@_pfchx', 'rts',
    '@_pfchs', 'lda #255', 'rts',
    '@end'];
  // The box test of the searching object (_pthobj its p + 1), a gosub to the one of its kind (pf-box-sub.js): a bB part reached by jsr.
  // (Made as the subroutine's code, so that the gosubs are tagged for the bank it is in.)
  const before = B.currentEventName;
  B.currentEventName = `subroutine_${PATH_SUBROUTINE}`;
  let box;
  try {
    box = ['@_pthokb', ...objects.flatMap((object, p) => [...(count > 1 ? [`if pthobj <> ${p + 1} then goto _pthok${p}`] : []),
      ...callPfBox(Blockly, object.name).split('\n').map((line) => line.trim()), 'return thisbank', ...(count > 1 ? [`@_pthok${p}`] : [])]),
    'return thisbank'];
  } finally {
    B.currentEventName = before;
  }
  // (An entry: its rts are jumps to its end, where the return goes back to the bank of the gosub.)
  const entry = (label, lines) => [`@${label}`, 'asm', ...lines.map((line) => (line === 'rts' ? `jmp ${label}x` : line)), `@${label}x`, '@end',
    'return'];
  const entries = [
    // (temp1 the object's p; pthnx, pthny the place.)
    ...entry('_pthfind', ['ldx temp1', 'jsr _pffind']),
    ...entry('_pthmove', ['ldx temp1', 'jsr _pfmove', 'sta temp1']),
    ...entry('_pthwinit', ['ldx temp1', 'jsr _pfwinit', 'sta temp1']),
    ...entry('_pthplace', ['ldx temp1', `stx ${pp}`, 'lda pthwr,x', 'tay', 'lda pthwc,x', 'tax', 'jsr _pfplace']),
    ...entry('_pthnext', ['ldx temp1', 'jsr _pfnext', 'sta temp1']),
    ...entry('_pthagain', ['ldx temp1', 'jsr _pfagain']),
    // (The way of the next step, and the steps left: a walking object's from the cell it walks to; else from the cell it is on.)
    ...entry('_pthdir', ['ldx temp1', 'lda pthos,x', 'cmp #2', 'bne _pthdr1', ...(plan.walkers ? ['lda pthwk,x', 'cmp #2', 'bne _pthdr2',
      'lda pthhd,x', 'sta temp1', 'rts', '@_pthdr2'] : []), 'jsr _pfdirc', 'sta temp1', 'rts', '@_pthdr1', 'lda #255', 'sta temp1']),
    ...entry('_pthlen', ['ldx temp1', 'lda pthos,x', 'cmp #2', 'bne _pthln1', ...(plan.walkers ? ['lda pthwk,x', 'cmp #2', 'bne _pthln2',
      `stx ${q1}`, 'lda pthwc,x', `sta ${q2}`, 'lda pthwr,x', `sta ${q3}`, 'jsr _pflenw', 'sta temp1', 'rts', '@_pthln2'] : []), 'jsr _pflenc',
    'sta temp1', 'rts', '@_pthln1', 'lda #0', 'sta temp1']),
    // (temp2 the corner, from 1; temp3 0 for its x, 1 for its y.)
    ...entry('_pthcorner', ['ldx temp1', `stx ${pp}`, 'lda temp2', 'jsr _pfcorner', 'beq _pthcr1', `lda ${wx}`, 'ldx temp3', 'beq _pthcr2',
      `lda ${wy}`, '@_pthcr2', 'sta temp1', 'rts', '@_pthcr1', 'lda #0', 'sta temp1']),
    // (The frame's steps: as many as its budget allows, see PXE_PATH_BUDGET. A wall step's cell found clear costs less: kind 6.)
    ...entry('_pthstep', [`lda #${budget}`, `sta ${bud}`, '@_pthsl', `lda ${obj}`, `ora ${any}`, 'beq _pthslx', 'jsr _pfcost', `sta ${cst}`,
      `lda ${bud}`, 'cmp pthcst', 'bcc _pthslx', 'lda #0', 'sta pthlv', 'jsr _pfgo', 'lda pthkd', 'cmp #1', 'beq _pthsl3', 'ldx pthkd',
      'jsr _pfchg', 'jmp _pthsl1', '@_pthsl3', `ldx ${obj}`, `lda ${boxHit}`, 'bne _pthsl4', 'lda _pfwc-1,x', 'jmp _pthsl1', '@_pthsl4',
      'lda _pfwl-1,x', '@_pthsl1', `sta ${cst}`, `lda ${bud}`, 'sec', `sbc ${cst}`, 'bcs _pthsl2', 'lda #0',
      '@_pthsl2', `sta ${bud}`, 'jmp _pthsl', '@_pthslx']),
  ];
  const tables = [...PATH_TABLES_6502, ['_pfsdir', SIGN_DIRECTIONS], ['_pfchb', PATH_COST_KINDS.map((kind) => (PXE_PATH_COSTS[kind] || [0, 0])[0])],
    ['_pfchl', PATH_COST_KINDS.map((kind) => (PXE_PATH_COSTS[kind] || [0, 0])[1])],
    ...[['_pfwc', 0], ['_pfwl', 1]].map(([name, which]) => [name, objects.map((object) => pxeWallCosts(B, object, g, dpcPlusRowLinesFor(config))[which])]), ['_pfbase', objects.map((object, p) => p * corners)],
    ['_pfxo', objects.map((object) => xOffsetOf(config, object.name))], ['_pfry', g.rowY], ['_pfym', g.mid.length ? g.mid : [255]],
    ...gridRowTables('pthgrid', g.cols, g.rows)];
  const data = ['asm', ...tables.map(([name, values]) => [`@${name}`, `.byte ${values.join(',')}`]).flat(), '@end'];
  B.subroutines[PATH_SUBROUTINE] = [...asm, ...box, ...entries, ...data].join('\n');
};
