// usage: node tests/projects/mkpath2600.cjs [pxe|pxedraw|dpc|std] -> tests/projects/path_<mode>.vcsgm (pxe the default), from fire_pxe_8_wall.vcsgm: path
// finding on the 2600 (asked 2026-12-28; generators/bbasic/pathfind.js). A playfield of 32 x 12 rows (11 shown, 16 lines a row on DPC+ and PXE,
// Superchip pfres 12 on the standard kernel): a border two columns wide at the sides and a row at the top and bottom (rows 0 and 10), and a wall
// at columns 16 and 17 from row 1 to row 7 (rows 8 and 9 open under it). The cells are 2 columns by a row: an 8 x 8 player at cell c, r is at
// x 8c + 16 (17 on the standard kernel), y 16r (DPC+, PXE: the top line; the player is 16 lines tall). Player 0 starts at cell 1, 1 (24, 16) and is moved "around walls"
// to cell 14, 1 (128, 16) at speed 2: down the left of the wall, under it and up the right. Player 1 at cell 1, 8 (24, 128) has a Find path to
// 128, 128 at frame 200: one corner, its end. Gameplay update: fc counts the frames; ar Player 0 arrived; st, pd, pl, pc, px, py Player 0's
// path found (1), direction, steps left, corners and the first corner's x and y until frame 200, then Player 1's (fc stops at 255). Check with
// emulator/pxepeek.cjs (PXE: player0x, player0y and the variables).
// DIAG=SAME|HALF|DOUBLE: a Set path diagonal cost block first in the gameplay start (written as path_<mode>_<diag>...); BEND=LOW|HIGH|NONE
// a Set path bend cost block (with OUT only); OUT=<file> writes
// there instead.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const mode = process.argv[2] || 'pxe';
const diag = process.env.DIAG || '';
// WALK=1: Player 1's Find path to Player 0's place (x1, y(1)), and once it is found a Move to around walls there (it walks the path
// found, no search again); WALK=moved: Player 1 put at Player 0's start first (off the cell its path was found from: searched again).
const walk = process.env.WALK || '';
const diagBlock = [...(diag ? [`<block type="path_diagonal_cost"><field name="COST">${diag}</field></block>`] : []),
  ...(process.env.BEND ? [`<block type="path_bend_cost"><field name="COST">${process.env.BEND}</field></block>`] : [])];
const names = ['fc', 'ar', 'st', 'pd', 'pl', 'pc', 'px', 'py', 'wk'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifElse = (condition, then, otherwise) => `<block type="controls_if"><mutation else="1"></mutation><value name="IF0">${condition}</value>` +
  `<statement name="DO0">${chain(then)}</statement><statement name="ELSE">${chain(otherwise)}</statement></block>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value></block>`;
const seek = (object, x, y, speed) => `<block type="object_seek_to"><field name="OBJECT">${object}</field><value name="X">${num(x)}</value>` +
  `<value name="Y">${num(y)}</value><value name="SPEED">${num(speed)}</value><field name="THROTTLE">FALSE</field><field name="AXIS">FALSE</field>` +
  '<field name="AROUND">TRUE</field></block>';
const find = (object, x, y) => `<block type="path_find"><field name="OBJECT">${object}</field><value name="X">${num(x)}</value><value name="Y">${num(y)}</value></block>`;
const status = (object) => `<block type="path_status"><field name="OBJECT">${object}</field><field name="STATUS">FOUND</field></block>`;
const reads = (object) => [ifElse(status(object), [set('st', num(1))], [set('st', num(0))]),
  set('pd', `<block type="path_direction"><field name="OBJECT">${object}</field></block>`),
  set('pl', `<block type="path_length"><field name="OBJECT">${object}</field></block>`),
  set('pc', `<block type="path_corners"><field name="OBJECT">${object}</field></block>`),
  ...['X', 'Y'].map((axis) => set(`p${axis.toLowerCase()}`, `<block type="path_corner"><field name="OBJECT">${object}</field><value name="N">${num(1)}</value>` +
    `<field name="AXIS">${axis}</field></block>`))];

const doc = yaml.load(fs.readFileSync(path.join(dir, 'fire_pxe_8_wall.vcsgm'), 'utf8'));
const rows = Array.from({length: 12}, (_, y) => Array.from({length: 32}, (__, x) => {
  if (y === 0 || y >= 10 || x <= 1 || x >= 30) return 'X';
  return (x === 16 || x === 17) && y <= 7 ? 'X' : '.';
}).join(''));
doc.backgrounds.backgrounds = [{id: 1, name: 'Maze', pixels: rows.join('\n'), customHeight: true}];
const c = doc.configuration;
c.projectTitle = `Path ${mode}`;
if (mode === 'std') {
  // (std, dpc, pxe, pxedraw.)
  Object.assign(c, {kernel: 'standard', pxe: false, enableSuperchip: true, pfres: 12, romSize: '16kSC'});
} else {
  Object.assign(c, {kernel: 'dpcplus', pxe: /^pxe/.test(mode), dpcPlusPfres: 12, dpcPlusRowScanlines: 16, pfres: 12});
}
const x0 = mode === 'std' ? 25 : 24;
const x1 = mode === 'std' ? 129 : 128;
const y = (r) => (mode === 'std' ? 16 * r + 15 : 16 * r);
// (A Set player y block takes the standard kernel's y on DPC+ and PXE: 2 y less the sprite's 16 lines there. Move to's y is the kernel's.)
const setY = (r) => (mode === 'std' ? y(r) : (y(r) + 16) / 2);
// (pxedraw: the paths with the Draw blocks' engine working at the same time: a circle over the lit left border (so the walls stay as they
// are) drawn a step a frame, a new one every 20 frames from fc 10 to 250 (every frame would fill the queue, and a Draw block with the queue
// full draws at once): the two take turns, a frame each, while a search runs.)
const circle = '<block type="background_draw_speed"><value name="STEPS">' + num(1) + '</value><next><block type="background_fill_circle">' +
  '<field name="OPERATION">on</field><field name="PADMODE">ALL</field><field name="SPREAD">FALSE</field><field name="STRETCH">FALSE</field>' +
  `<value name="X">${num(0)}</value><value name="Y">${num(5)}</value><value name="RADIUS">${num(1)}</value><value name="PADDING">${num(0)}</value></block></next></block>`;
const start = [...diagBlock, pset(0, 'x', num(x0)), pset(0, 'y', num(setY(1))), pset(1, 'x', num(x0)), pset(1, 'y', num(setY(8))), seek('player0', x1, y(1), 2)];
// (fc stops at 255, so that the reads stay with Player 1 from frame 200 on; ar and st are read by an If that is never true: a variable only
// set is left out of the program.)
const update = [
  ifThen(compare('LT', get('fc'), num(255)), [change('fc')]),
  ...(mode === 'pxedraw' ? Array.from({length: 13}, (_, n) => ifThen(compare('EQ', get('fc'), num(10 + 20 * n)), [circle])) : []),
  ifThen(compare('EQ', get('ar'), num(77)), [set('fc', get('st'))]),
  ifElse('<block type="object_seek_arrived"><field name="OBJECT">player0</field></block>', [set('ar', num(1))], [set('ar', num(0))]),
  ifThen(compare('EQ', get('fc'), num(200)), [find('player1', x1, walk ? y(1) : y(8))]),
  ...(walk ? [ifThen('<block type="logic_operation"><field name="OP">AND</field><value name="A">' + compare('EQ', get('wk'), num(0)) +
    '</value><value name="B">' + status('player1') + '</value></block>', [...(walk === 'moved' ? [pset(1, 'x', num(x0)), pset(1, 'y', num(setY(1)))] : []),
    seek('player1', x1, y(1), 2), set('wk', num(1))])] : []),
  ifElse(compare('LT', get('fc'), num(200)), reads('player0'), reads('player1')),
];
const event = (eventId, name, list, top) => `<block type="event_block" id="${eventId}" x="20" y="${top}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
fs.writeFileSync(process.env.OUT || path.join(dir, `path_${mode}${diag ? '_' + diag.toLowerCase() : ''}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
